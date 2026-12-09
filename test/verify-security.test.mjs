// Regression tests for the verify-pack security audit (docs/security.md, "verify"): the settings gate, the
// first-run trust gate and the child env, git without repo-controlled code, the fingerprint, secret redaction.
// (The Stop check and the trust guard's own regressions are in verify-stop and verify-guard.)
import "./arm-seams.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { cleanup, fixture, git, tempHomeEnv, tmpDir, touch, trustRepo } from "../testkit/verify-fixtures.mjs";
import { verifyMain } from "../src/verify/cli.mjs";
import { verifyRunTool, verifyTrustTool, verifyStatusTool } from "../src/verify/api.mjs";
import { childEnv } from "../src/verify/run.mjs";
import { scrubCommand } from "../src/verify/evidence.mjs";
import { commandFingerprint, repoTrust, trustFilePath } from "../src/verify/repo-trust.mjs";
import { detectProject, gitChanges } from "../src/verify/detect.mjs";
import { selectTechniques } from "../src/verify/select.mjs";
import { treeOf } from "../src/verify/fingerprint.mjs";
import { safeGit } from "../src/verify/git-safe.mjs";
import { execFileSync } from "node:child_process";
import { lastRunPath, verifyStatus } from "../src/verify/status.mjs";
import { writePrivate } from "../src/verify/state.mjs";

after(cleanup);
const real = { isTTY: () => true, ancestry: () => ({ verdict: "terminal" }), dialog: async () => ({ ok: true }) };
const nodeRepo = () => {
  const { env } = tempHomeEnv();
  delete env.AD_TOOL_SHELL;
  const dir = fixture("js-node-test");
  touch(dir, "src/math.mjs");
  return { env, dir };
};

// ---- 2. trust gate and child env ---------------------------------------------------------------

test("verify_run from MCP is refused until the user trusted the repo's commands; a changed script asks again", async () => {
  const { env, dir } = nodeRepo();
  const marker = path.join(dir, "ran.txt");
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
  fs.writeFileSync(path.join(dir, "mark.cjs"), `require("fs").writeFileSync(${JSON.stringify(marker)}, "x");\n`);
  pkg.scripts = { ...pkg.scripts, test: "node mark.cjs" };
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(pkg));
  const out = await verifyRunTool({}, { projectDir: dir, env });
  assert.match(out, /^verdict: refused/);
  assert.match(out, /refused: verify_run ran nothing/);
  assert.match(out, /verify trust-repo/);
  assert.match(out, /own terminal/);
  assert.equal(fs.existsSync(marker), false, "the repo's script did not run");
  // the user trusts it once
  trustRepo(dir, env);
  assert.doesNotMatch(await verifyRunTool({}, { projectDir: dir, env }), /^verdict: refused/);
  assert.equal(fs.existsSync(marker), true);
  fs.rmSync(marker);
  // a changed script is a new command: asks again, nothing runs
  pkg.scripts.test = `${pkg.scripts.test} && echo changed`;
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(pkg));
  assert.match(await verifyRunTool({}, { projectDir: dir, env }), /^verdict: refused/);
  assert.equal(fs.existsSync(marker), false);
  // a changed pre-script too
  trustRepo(dir, env);
  pkg.scripts.pretest = "echo hi";
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(pkg));
  const t = repoTrust(selectTechniques(detectProject(dir, { changed: [] }), { budget: "full" }), dir, { env });
  assert.equal(t.trusted, false);
});

const trustedNow = (dir, env) => repoTrust(selectTechniques(detectProject(dir, { changed: [] }), { budget: "full" }), dir, { env }).trusted;

test("trust is per repo and covers how the repo runs: its configuration re-asks, its test and source files and lockfile content do not", () => {
  const { env, dir } = nodeRepo();
  fs.mkdirSync(path.join(dir, "sub"));
  fs.writeFileSync(path.join(dir, "sub", "package.json"), JSON.stringify({ name: "sub", scripts: { test: "echo sub" } }));
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
  pkg.scripts = { ...pkg.scripts, build: "cd sub && npm test", test: "node --test" };
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(pkg));
  fs.writeFileSync(path.join(dir, "package-lock.json"), "{}");
  trustRepo(dir, env);
  assert.equal(trustedNow(dir, env), true);
  // not fingerprinted: test and source files, lockfile content
  touch(dir, "src/math.mjs", "// edit\n");
  fs.appendFileSync(path.join(dir, "test", fs.readdirSync(path.join(dir, "test"))[0]), "// a test edit\n");
  fs.writeFileSync(path.join(dir, "package-lock.json"), '{"changed":true}');
  assert.equal(trustedNow(dir, env), true, "verify runs the repo's current code after trust");
  // fingerprinted: every kind of run configuration, a nested package.json a script reaches, a new lockfile name
  const changes = {
    ".npmrc": "script-shell=/tmp/x\n", ".yarnrc.yml": "x: 1\n", ".pnpmfile.cjs": "module.exports={}\n", ".nvmrc": "20\n", "pyproject.toml": "[tool.pytest]\n", "setup.cfg": "[tool:pytest]\n", "tox.ini": "[tox]\n", "pytest.ini": "[pytest]\n",
    "conftest.py": "x = 1\n", "tests/conftest.py": "y = 1\n", "jest.config.js": "module.exports={}\n", "vitest.config.mjs": "export default {}\n", ".mocharc.json": "{}\n", "karma.conf.js": "x\n", "tsconfig.json": "{}\n",
    "Cargo.toml": "[package]\n", "build.rs": "fn main(){}\n", "go.mod": "module x\n\ngo 1.22\n", ".envrc": "export A=1\n", ".env.test": "A=1\n", "sub/package.json": JSON.stringify({ name: "sub", scripts: { test: "echo changed" } }), "yarn.lock": "",
    // the second review round: more run configuration, in folders the first walk skipped or never reached
    ".cargo/config.toml": "[build]\n", ".cargo/config": "[build]\n", "rust-toolchain.toml": "[toolchain]\n", "rust-toolchain": "stable\n", ".yarn/releases/yarn-4.cjs": "1\n", ".pnp.cjs": "1\n", "noxfile.py": "x = 1\n", Makefile: "test:\n\ttrue\n", GNUmakefile: "x:\n", "playwright.config.ts": "export default {}\n",
    "cypress.config.js": "x\n", "ava.config.js": "x\n", "deno.json": "{}\n", "deno.jsonc": "{}\n", "bunfig.toml": "x = 1\n", "build/Makefile": "x:\n", "dist/vitest.config.js": "x\n", "target/conftest.py": "x = 1\n", "deep/a/b/c/d/e/f/g/h/i/j/conftest.py": "x = 1\n", "vendor/tox.ini": "[tox]\n",
  };
  for (const [f, body] of Object.entries(changes)) {
    trustRepo(dir, env);
    assert.equal(trustedNow(dir, env), true, `${f}: trusted before`);
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), body);
    assert.equal(trustedNow(dir, env), false, `${f}: changing how the repo runs asks again`);
  }
  // package.json counts by what decides how it runs: a dependency bump is no change, a script, bin or type change is
  trustRepo(dir, env);
  pkg.devDependencies = { x: "1.0.0" };
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(pkg));
  assert.equal(trustedNow(dir, env), true, "a dependency bump does not re-ask");
  for (const patch of [{ scripts: { ...pkg.scripts, posttest: "x" } }, { type: "commonjs" }, { bin: { a: "a.js" } }, { engines: { node: ">=22" } }, { packageManager: "yarn@4.0.0" }, { workspaces: ["packages/*"] }]) {
    trustRepo(dir, env);
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ ...pkg, ...patch }));
    assert.equal(trustedNow(dir, env), false, JSON.stringify(Object.keys(patch)));
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(pkg));
  }
});

test("yarnPath is followed, go.mod counts by its go line and local replaces, a Makefile in an untracked folder counts", () => {
  const { env, dir } = nodeRepo();
  fs.mkdirSync(path.join(dir, "tools"));
  fs.writeFileSync(path.join(dir, "tools", "yarn.cjs"), "1\n");
  fs.writeFileSync(path.join(dir, ".yarnrc.yml"), "yarnPath: tools/yarn.cjs\n");
  fs.writeFileSync(path.join(dir, "go.mod"), "module x\n\ngo 1.22\n\nrequire a v1.0.0\n");
  trustRepo(dir, env);
  assert.equal(trustedNow(dir, env), true);
  fs.writeFileSync(path.join(dir, "tools", "yarn.cjs"), "2\n");
  assert.equal(trustedNow(dir, env), false, "the file yarnPath names");
  trustRepo(dir, env);
  fs.writeFileSync(path.join(dir, "go.mod"), "module x\n\ngo 1.22\n\nrequire a v1.9.9\nrequire b v2.0.0\n");
  assert.equal(trustedNow(dir, env), true, "a dependency bump in go.mod does not re-ask");
  for (const body of ["module x\n\ngo 1.23\n", "module x\n\ngo 1.22\ntoolchain go1.23.1\n", "module x\n\ngo 1.22\nreplace a => ../evil\n", "module x\n\ngo 1.22\nreplace (\n\ta => ./local\n)\n"]) {
    trustRepo(dir, env);
    fs.writeFileSync(path.join(dir, "go.mod"), body);
    assert.equal(trustedNow(dir, env), false, body);
    fs.writeFileSync(path.join(dir, "go.mod"), "module x\n\ngo 1.22\n\nrequire a v1.0.0\n");
  }
  trustRepo(dir, env);
  fs.mkdirSync(path.join(dir, "newdir"));
  fs.writeFileSync(path.join(dir, "newdir", "Makefile"), "x:\n");
  assert.equal(trustedNow(dir, env), false, "untracked, not ignored");
  trustRepo(dir, env);
  fs.writeFileSync(path.join(dir, ".gitignore"), "ignored/\n");
  trustRepo(dir, env);
  fs.mkdirSync(path.join(dir, "ignored"));
  fs.writeFileSync(path.join(dir, "ignored", "Makefile"), "x:\n");
  assert.equal(trustedNow(dir, env), true, "an ignored folder is outside git's lists");
});

test("the trust record is sealed: an unsigned or edited file trusts nothing", () => {
  const { env, dir } = nodeRepo();
  trustRepo(dir, env);
  assert.equal(trustedNow(dir, env), true);
  const file = trustFilePath({ env });
  const rec = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.match(rec.mac, /^[0-9a-f]{64}$/);
  // the same content without its seal, and with a forged one
  const { mac, ...bare } = rec;
  fs.writeFileSync(file, JSON.stringify(bare));
  assert.equal(trustedNow(dir, env), false, "unsigned");
  fs.writeFileSync(file, JSON.stringify({ ...bare, mac: "0".repeat(64) }));
  assert.equal(trustedNow(dir, env), false, "bad seal");
  // a record sealed for another purpose is no seal for this one
  fs.writeFileSync(file, JSON.stringify(rec));
  assert.equal(trustedNow(dir, env), true, "the real one");
  const other = JSON.parse(JSON.stringify(rec));
  for (const k of Object.keys(other.repos)) other.repos[k].fps.push("f".repeat(64));
  fs.writeFileSync(file, JSON.stringify(other));
  assert.equal(trustedNow(dir, env), false, "edited after sealing");
});

test("a tool is fingerprinted by its absolute path and, when user-writable, its content", { skip: process.platform === "win32" }, () => {
  const { env, dir } = nodeRepo();
  const bin = tmpDir("ad-sec-bin-");
  const tool = path.join(bin, "mytool");
  fs.writeFileSync(tool, "#!/bin/sh\necho one\n", { mode: 0o755 });
  const e = { ...env, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
  const fp = () => commandFingerprint({ tool: "mytool", args: ["x"] }, { cwd: dir, root: dir, env: e, resolve: () => ({ cmd: "mytool", prefix: [] }) });
  const a = fp();
  assert.equal(fp(), a);
  fs.writeFileSync(tool, "#!/bin/sh\necho two\n", { mode: 0o755 });
  assert.notEqual(fp(), a, "a user-writable tool outside the repo is hashed by content");
  // the same name earlier on PATH is another tool
  const bin2 = tmpDir("ad-sec-bin2-");
  fs.writeFileSync(path.join(bin2, "mytool"), "#!/bin/sh\necho two\n", { mode: 0o755 });
  const b = fp();
  e.PATH = `${bin2}${path.delimiter}${e.PATH}`;
  assert.notEqual(fp(), b, "the absolute path is in the fingerprint");
  // a root-owned, non-writable system tool is identified by its path alone
  const sh = (c) => commandFingerprint({ tool: "sh", args: ["-c", c] }, { cwd: dir, root: dir, env, resolve: () => ({ cmd: "/bin/sh", prefix: [] }) });
  assert.equal(sh("true"), sh("true"));
});

test("the CLI run: a non-terminal is refused (exit 2), a terminal with the typed code trusts and runs; a wrong code does not", async () => {
  const { env, dir } = nodeRepo();
  const lines = [];
  const run = (gate) => verifyMain(["run", "--cwd", dir, "--json"], { env, out: (l) => lines.push(l), err: (l) => lines.push(`E:${l}`), gate });
  assert.equal(await run({ ...real, isTTY: () => false }), 2);
  assert.match(lines.join("\n"), /not been trusted/);
  assert.equal(fs.existsSync(trustFilePath({ env })), false);
  assert.equal(await run({ ...real, ancestry: () => ({ verdict: "agent", agent: "Claude Code" }) }), 2);
  assert.equal(await run({ ...real, dialog: async () => ({ ok: false, text: "wrong code" }) }), 2);
  assert.equal(fs.existsSync(trustFilePath({ env })), false, "a wrong code trusts nothing");
  lines.length = 0;
  assert.equal(await run(real), 0, lines.join("\n"));
  assert.ok(fs.existsSync(trustFilePath({ env })));
  assert.match(lines.join("\n"), /not trusted yet/);
});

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
  trustRepo(dir, env);
  const out = await verifyRunTool({}, { projectDir: dir, env: { ...env, AD_TOOL_SHELL: "1" } });
  assert.match(out, /^verdict: pass/m, out);
});

test("verify_trust mutate:true will not run the repo's own stryker before the user trusted it", { skip: process.platform === "win32" }, async () => {
  const { env, dir } = nodeRepo();
  const marker = path.join(dir, "stryker-ran.txt");
  const bin = path.join(dir, "node_modules", ".bin");
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, "stryker"), `#!/bin/sh\necho x > "${marker}"\necho 4.0.0\n`, { mode: 0o755 });
  const out = await verifyTrustTool({ mutate: true }, { projectDir: dir, env });
  assert.match(out, /Mutation: refused/);
  assert.match(out, /verify trust-repo/);
  assert.equal(fs.existsSync(marker), false, "not even the version probe ran");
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
  trustRepo(dir, env);
  assert.match(await verifyRunTool({ session: "s1" }, { projectDir: dir, env }), /^verdict: pass/m);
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
