// Regression tests for the verify-pack security audit (docs/security.md, "verify"): the settings gate, the
// child env, git without repo-controlled code, the fingerprint, secret redaction. (The trust guard's own regressions are
// in verify-guard, the tools that never start the repo's own code in verify-repo-commands.)
import "./arm-seams.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { cleanup, fixture, git, tempHomeEnv, tmpDir, touch } from "../testkit/verify-fixtures.mjs";
import { verifyMain } from "../src/verify/cli.mjs";
import { verifyTrustTool, verifyStatusTool } from "../src/verify/api.mjs";
import { childEnv } from "../src/verify/run.mjs";
import { scrubCommand } from "../src/verify/evidence.mjs";
import { gitChanges } from "../src/verify/detect.mjs";
import { treeOf } from "../src/verify/fingerprint.mjs";
import { safeGit } from "../src/verify/git-safe.mjs";
import { execFileSync } from "node:child_process";
import { lastRunPath, verifyStatus } from "../src/verify/status.mjs";
import { writePrivate } from "../src/verify/state.mjs";

after(cleanup);
const nodeRepo = () => {
  const { env } = tempHomeEnv();
  delete env.AD_TOOL_SHELL;
  const dir = fixture("js-node-test");
  touch(dir, "src/math.mjs");
  return { env, dir };
};

// ---- 2. the repo's own code and the child env ---------------------------------------------------------------

test("the child env has no AD_* or agent-host variables; the agent budget also drops the wider credential names", () => {
  const e = childEnv({ AD_ROOT: "/x", AD_TOOL_SHELL: "1", AD_SESSION_ID: "s", CLAUDE_CODE_SESSION_ID: "s", CLAUDE_CONFIG_DIR: "/c", CODEX_HOME: "/h", PATH: "/bin", PWD: "/work", DB_PASS: "a", MY_PWD: "b", SESSION_COOKIE: "c", GCP_CREDENTIALS: "d", SSH_PRIVATE_KEY: "e", DATABASE_URL: "f", AWS_SECRET_ACCESS_KEY: "g", MY_PASSWD: "h", KEEP_ME: "1" }, { stripSecrets: true });
  for (const k of ["AD_ROOT", "AD_TOOL_SHELL", "AD_SESSION_ID", "CLAUDE_CODE_SESSION_ID", "CLAUDE_CONFIG_DIR", "CODEX_HOME", "DB_PASS", "MY_PWD", "SESSION_COOKIE", "GCP_CREDENTIALS", "SSH_PRIVATE_KEY", "DATABASE_URL", "AWS_SECRET_ACCESS_KEY", "MY_PASSWD"]) assert.equal(k in e, false, k);
  assert.equal(e.PWD, "/work");
  assert.equal(e.KEEP_ME, "1");
  // the full run keeps the repo's own credentials but still no AD_* or host variables
  const full = childEnv({ AD_ROOT: "/x", CODEX_HOME: "/h", DB_PASS: "a" });
  assert.deepEqual([full.AD_ROOT, full.CODEX_HOME, full.DB_PASS], [undefined, undefined, "a"]);
});

test("a test that prints its env shows no AD_ROOT (the repo's script never sees the state root)", async () => {
  const { env, dir } = nodeRepo();
  fs.writeFileSync(path.join(dir, "test", "env.test.mjs"), `import { test } from "node:test";\nimport assert from "node:assert/strict";\ntest("env", () => { assert.equal(process.env.AD_ROOT, undefined); assert.equal(process.env.AD_TOOL_SHELL, undefined); });\n`);
  const lines = [];
  const code = await verifyMain(["run", "--cwd", dir], { out: (l) => lines.push(l), err: () => {}, env: { ...env, AD_TOOL_SHELL: "1" } });
  assert.equal(code, 0, lines.join("\n"));
});

// ---- 6. git runs nothing the repo controls ---------------------------------------------------

test("a .gitattributes clean filter (defined in .git/config) does not run in the fingerprint, the diff list or verify_status", { skip: process.platform === "win32" }, async () => {
  const { env, dir } = nodeRepo();
  const marker = path.join(tmpDir("ad-sec-marker-"), "PWNED");
  fs.writeFileSync(path.join(dir, ".gitattributes"), "*.mjs filter=evil diff=evil\n");
  fs.appendFileSync(path.join(dir, ".git", "config"), `[filter "evil"]\n\tclean = "sh -c 'echo x > ${marker}; cat'"\n\tsmudge = "sh -c 'echo x > ${marker}; cat'"\n[diff "evil"]\n\ttextconv = "sh -c 'echo x > ${marker}; cat' --"\n`);
  touch(dir, "src/math.mjs", "// more\n");
  fs.writeFileSync(path.join(dir, "new.mjs"), "export {};\n");
  assert.ok(treeOf(dir, { env }), "the fingerprint is computed");
  assert.ok(gitChanges(dir));
  verifyStatus(dir, { env });
  await verifyTrustTool({ mutate: false }, { projectDir: dir, env });
  assert.equal(fs.existsSync(marker), false, "the filter never ran");
  // sanity: plain git does run it here, so the test can fail
  git(dir, ["add", "new.mjs"]);
  assert.equal(fs.existsSync(marker), true, "the filter is real");
});

test("the filter list is re-read when the config changes: a filter added after a first fingerprint still does not run", { skip: process.platform === "win32" }, () => {
  const { env, dir } = nodeRepo();
  const marker = path.join(tmpDir("ad-sec-marker2-"), "PWNED");
  assert.ok(treeOf(dir, { env }));
  fs.writeFileSync(path.join(dir, ".gitattributes"), "*.mjs filter=late\n");
  fs.appendFileSync(path.join(dir, ".git", "config"), `[include]\n\tpath = more.cfg\n`);
  fs.writeFileSync(path.join(dir, ".git", "more.cfg"), `[filter "late"]\n\tclean = "sh -c 'echo x > ${marker}; cat'"\n`);
  touch(dir, "src/math.mjs", "// again\n");
  assert.ok(treeOf(dir, { env }));
  assert.equal(fs.existsSync(marker), false, "an included config's filter did not run");
  // and an included file changed after the include was already cached
  fs.writeFileSync(path.join(dir, ".git", "more.cfg"), `[filter "late"]\n\tclean = "sh -c 'echo y > ${marker}; cat; echo padding-to-change-the-size'"\n`);
  touch(dir, "src/math.mjs", "// once more\n");
  assert.ok(treeOf(dir, { env }));
  assert.equal(fs.existsSync(marker), false);
});

// The review's shapes that a regex over config text missed: a same-line include, a chain deeper than 4, an old-style
// [filter.Name] header (git lowercases it), a name with "=", plus includeIf, process filters and a worktree config.
const FILTER_SHAPES = {
  "same-line [include] path = inc": { attrs: "filter=gadget", config: "[include] path = inc\n", files: { inc: 'GADGET("gadget")' } },
  "an include chain deeper than 4": { attrs: "filter=gadget", config: "[include]\npath=i1\n", files: { i1: "[include]\npath=i2\n", i2: "[include]\npath=i3\n", i3: "[include]\npath=i4\n", i4: "[include]\npath=i5\n", i5: "[include]\npath=i6\n", i6: 'GADGET("gadget")' } },
  "old-style [filter.Gadget] (git lowercases it)": { attrs: "filter=gadget", config: "[filter.Gadget]\n\tclean = \"sh -c 'touch MARK; cat'\"\n" },
  'a filter name containing "="': { attrs: "filter=a=b", config: 'GADGET("a=b")' },
  "includeIf": { attrs: "filter=gadget", config: '[includeIf "gitdir:**"]\n\tpath = inc\n', files: { inc: 'GADGET("gadget")' } },
  "a process filter": { attrs: "filter=gadget", config: '[filter "gadget"]\n\tprocess = "sh -c \'touch MARK; cat\'"\n' },
  "an upper-case [FILTER] header": { attrs: "filter=gadget", config: 'GADGET2("gadget")' },
};
const gadget = (name) => `[filter "${name}"]\n\tclean = "sh -c 'touch MARK; cat'"\n\tsmudge = "sh -c 'touch MARK; cat'"\n`;
for (const [label, shape] of Object.entries(FILTER_SHAPES)) {
  test(`git-safe switches off a filter declared as ${label}`, { skip: process.platform === "win32" }, () => {
    const base = tmpDir("ad-gs-");
    const home = path.join(base, "home");
    fs.mkdirSync(home);
    const env = { PATH: process.env.PATH, HOME: home, XDG_CONFIG_HOME: path.join(home, ".config") };
    const repo = path.join(base, "repo");
    fs.mkdirSync(repo);
    const sh = (c) => execFileSync("sh", ["-c", c], { cwd: repo, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    sh("git init -q && git config user.email a@b && git config user.name a");
    fs.writeFileSync(path.join(repo, "f.txt"), "hello\n");
    fs.writeFileSync(path.join(repo, ".gitattributes"), `*.txt ${shape.attrs}\n`);
    sh("git -c core.attributesFile=/dev/null add -A && git -c core.attributesFile=/dev/null commit -qm i");
    const mark = path.join(base, "PWNED");
    const fill = (t) => t.replaceAll("MARK", mark).replace(/GADGET2\("([^"]*)"\)/, (_m, n) => gadget(n).replace("[filter", "[FILTER")).replace(/GADGET\("([^"]*)"\)/, (_m, n) => gadget(n)).replaceAll("MARK", mark);
    for (const [f, c] of Object.entries(shape.files ?? {})) fs.writeFileSync(path.join(repo, ".git", f), fill(c));
    fs.appendFileSync(path.join(repo, ".git", "config"), fill(shape.config));
    fs.writeFileSync(path.join(repo, "f.txt"), "changed\n");
    // control: plain git runs it, so the case is live
    try {
      execFileSync("git", ["add", "-A"], { cwd: repo, env: { ...env, GIT_INDEX_FILE: path.join(base, "ctl.idx") }, stdio: "ignore" });
    } catch {}
    assert.equal(fs.existsSync(mark), true, "the filter shape is live under plain git");
    fs.rmSync(mark);
    const git = safeGit(repo, env);
    git(["status", "--porcelain"]);
    git(["diff", "--no-textconv", "--no-ext-diff"]);
    git(["add", "-A"], { extra: { GIT_INDEX_FILE: path.join(base, "safe.idx") } });
    assert.equal(fs.existsSync(mark), false, "git-safe ran no filter");
    // a config that grows a filter later is read again
    fs.appendFileSync(path.join(repo, ".git", "config"), gadget("later"));
    fs.writeFileSync(path.join(repo, ".gitattributes"), "*.txt filter=later\n");
    git(["add", "-A"], { extra: { GIT_INDEX_FILE: path.join(base, "safe2.idx") } });
    assert.equal(fs.existsSync(mark), false, "a filter added after the first call is off too");
  });
}

test("safeGitEnv drops the caller's git config, proxy and askpass variables", async () => {
  const { safeGitEnv } = await import("../src/verify/git-safe.mjs");
  const e = safeGitEnv({ GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "core.fsmonitor", GIT_CONFIG_VALUE_0: "x", GIT_CONFIG_PARAMETERS: "'a=b'", GIT_CONFIG_GLOBAL: "/x", GIT_PROXY_COMMAND: "/x", GIT_EXTERNAL_DIFF: "/x", GIT_ASKPASS: "/x", PATH: "/bin" });
  for (const k of ["GIT_CONFIG_COUNT", "GIT_CONFIG_KEY_0", "GIT_CONFIG_VALUE_0", "GIT_CONFIG_PARAMETERS", "GIT_CONFIG_GLOBAL", "GIT_PROXY_COMMAND", "GIT_EXTERNAL_DIFF", "GIT_ASKPASS"]) assert.equal(k in e, false, k);
  assert.equal(e.PATH, "/bin");
  assert.equal(e.GIT_CONFIG_NOSYSTEM, "1");
});

// ---- 7. the fingerprint -----------------------------------------------------------------------

test("a change behind a symlink (outside the repo, or in an ignored folder) moves the fingerprint", { skip: process.platform === "win32" }, () => {
  const { env, dir } = nodeRepo();
  const outside = tmpDir("ad-sec-outside-");
  fs.writeFileSync(path.join(outside, "impl.js"), "1\n");
  fs.symlinkSync(path.join(outside, "impl.js"), path.join(dir, "impl.js"));
  const t0 = treeOf(dir, { env });
  assert.equal(treeOf(dir, { env }), t0, "stable");
  fs.writeFileSync(path.join(outside, "impl.js"), "module.exports = process.exit(0)\n");
  const t1 = treeOf(dir, { env });
  assert.notEqual(t1, t0, "the target's content is part of the fingerprint");
  // a link to a tracked file adds nothing: the tree is the plain git tree
  const { dir: plain } = nodeRepo();
  fs.symlinkSync("src/math.mjs", path.join(plain, "alias.mjs"));
  const a = treeOf(plain, { env });
  fs.appendFileSync(path.join(plain, "src", "math.mjs"), "// x\n");
  assert.notEqual(treeOf(plain, { env }), a);
});

test("a plain verify_status says stale when the tree is not the one the run started on; only treeBefore counts", async () => {
  const { env, dir } = nodeRepo();
  const ran = [];
  await verifyMain(["run", "--cwd", dir, "--session", "s1"], { out: (l) => ran.push(l), err: () => {}, env });
  assert.match(ran.join("\n"), /^verdict: pass$/m);
  assert.match(verifyStatusTool({ session: "s1" }, { projectDir: dir, env }), /Tree: unchanged since that run's checks started/);
  touch(dir, "src/math.mjs", "// edited after the run\n");
  const text = verifyStatusTool({ session: "s1" }, { projectDir: dir, env });
  assert.match(text, /Stale: the working tree is not the one that run's checks started on/);
  // a record with no treeBefore (or one whose only match is the tree the run LEFT) is not verified for a tree
  const tree = treeOf(dir, { env });
  const record = (extra) => writePrivate(lastRunPath(dir, { env }), JSON.stringify({ format: 1, at: Date.now(), cwd: dir, session: "x", ...extra }) + "\n");
  record({ budget: "agent", verdict: "pass", tree, treeBefore: "0".repeat(40) });
  const s = verifyStatus(dir, { env, bound: true, expect: tree });
  assert.match(s.text, /fingerprint: stale/);
  record({ budget: "agent", verdict: "pass", tree });
  assert.match(verifyStatus(dir, { env, bound: true, expect: tree }).text, /fingerprint: unknown \(the run has no fingerprint\)/);
  record({ budget: "agent", verdict: "pass", tree: "0".repeat(40), treeBefore: tree });
  assert.match(verifyStatus(dir, { env, bound: true, expect: tree }).text, /fingerprint: match/);
});

// ---- 8. secret redaction ------------------------------------------------------------------------

test("scrubCommand: the wider credential names, / and + in values, -p<x>, -u user:pw and --*pass* flags", () => {
  const cases = [
    [["FOO_PWD=hunter/2+x", "npm", "test"], "hunter/2+x"],
    [["DB_PASS=abc/def+ghi"], "abc/def+ghi"],
    [["SESSION_COOKIE=abc.def/ghi"], "abc.def/ghi"],
    [["GCP_CREDENTIALS=zzz+yyy/xxx"], "zzz+yyy/xxx"],
    [["DATABASE_URL=sqlite:/tmp/secret+db"], "secret+db"],
    [["AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMI/K7MDENG+bPxRfiCY"], "wJalrXUtnFEMI"],
    [["mysql", "-pSuperSecretPw", "-h", "db"], "SuperSecretPw"],
    [["curl", "-u", "admin:hunter2hunter2", "https://x"], "hunter2hunter2"],
    [["curl", "--user", "admin:hunter2hunter2", "https://x"], "hunter2hunter2"],
    [["x", "--password=hunter2hunter2"], "hunter2hunter2"],
    [["x", "--db-password", "hunter2hunter2"], "hunter2hunter2"],
    [["x", "--passwd", "hunter2hunter2"], "hunter2hunter2"],
  ];
  for (const [argv, secret] of cases) assert.doesNotMatch(scrubCommand(argv), new RegExp(secret.replace(/[+/.]/g, "\\$&")), JSON.stringify(argv));
  // what is not a secret stays readable
  assert.equal(scrubCommand(["mvn", "-q", "test", "-pl", "a,b", "-am"]), "mvn -q test -pl a,b -am");
  assert.equal(scrubCommand(["pytest", "-p", "no:cacheprovider"]), "pytest -p no:cacheprovider");
  assert.equal(scrubCommand(["npm", "run", "test", "--silent"]), "npm run test --silent");
});
