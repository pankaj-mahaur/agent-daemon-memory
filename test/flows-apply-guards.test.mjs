// What keeps an Apply nobody confirms safe, on a real run (init, base, workspace, pointer, snapshots, end, apply, undo):
//   - files that run code by themselves are left out and listed; the ones that run on a build or in CI are named;
//   - `--checks pass` is refused when the engine's record for the same tree, or the run's pointer, says otherwise,
//     and a run ends once;
//   - a branch switched meanwhile holds the result; file modes come back on undo; a cut-short Apply can be undone;
//   - ignored files nothing makes again are named before a clean-up.
// The ad root is passed in, never read from the environment.

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { applyMain, applyRun } from "../src/flows/apply.mjs";
import { configPathReason, runnableReason } from "../src/flows/dotgit.mjs";
import { GIT_APPLY_WRITES, GIT_READ_ONLY, gitRunner, hooksFolder } from "../src/flows/git.mjs";
import { pointerFile } from "../src/flows/guard.mjs";
import { begin } from "../src/flows/inplace.mjs";
import { loadSources } from "../src/flows/sources.mjs";
import { renderClaude } from "../src/flows/render-claude.mjs";
import { loadPack, renderPack } from "../src/flows/packs.mjs";
import { findRun, stateMain } from "../src/flows/state.mjs";
import { snapshotLines } from "../src/flows/templates.mjs";
import { resolveFlowsCwd } from "../src/verify/flows-gate.mjs";
import { projectSlug } from "../src/verify/state.mjs";

const posix = process.platform !== "win32";
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "flows-guards-")));
process.on("exit", () => fs.rmSync(tmp, { recursive: true, force: true }));
const ENV = { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: path.join(tmp, "no-global"), HOME: tmp };
const git = (cwd, ...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", "-c", "maintenance.auto=false", "-c", "gc.auto=0", ...args], { cwd, env: ENV, stdio: ["ignore", "pipe", "pipe"] }).toString().trim();
const sh = (line, cwd) => execFileSync("bash", ["-c", line], { cwd, env: ENV, stdio: ["ignore", "pipe", "pipe"] }).toString().trim();
const write = (dir, files) => {
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    if (text === null) fs.rmSync(path.join(dir, f), { force: true });
    else fs.writeFileSync(path.join(dir, f), text);
  }
};
let n = 0;

/** A live run whose workspace holds `edit`. → { T, W, root, runId, end0, end1, state, apply } */
function liveRun({ files = {}, edit = {}, setup = () => {} } = {}) {
  const name = `r${++n}`;
  const T = path.join(tmp, name);
  const root = path.join(tmp, `ad-${name}`);
  fs.mkdirSync(T, { recursive: true });
  git(T, "init", "-q", "-b", "main");
  write(T, { "a.txt": "a\n", ".gitignore": "node_modules/\n.env\nlocal.db\n.claude/worktrees/\n", ...files });
  git(T, "add", "-A");
  git(T, "commit", "-q", "-m", "init");
  setup(T);
  const state = (...args) => {
    let out = "";
    const code = stateMain(args, { write: (s) => (out += s), env: ENV, root });
    return code === 0 ? JSON.parse(out) : { error: out.trim() };
  };
  const apply = async (...argv) => {
    let out = "";
    const code = await applyMain(argv, { write: (s) => (out = s), env: ENV, root });
    return { code, ...JSON.parse(out) };
  };
  const { runId, W, meta, lines, error } = state("init", "--project", T, "--session", "s-1", "--preset", "build");
  assert.ok(runId, error);
  sh(lines.copyIndex, T);
  sh(lines.add, T);
  const base = sh(lines.commit.replace("<TREE>", sh(lines.writeTree, T)), T);
  sh(lines.ref.replace("<BASE>", base), T);
  assert.equal(state("base", "--run", runId, "--sha", base).ok, true);
  sh(lines.worktree.replace("<BASE>", base), T);
  fs.mkdirSync(meta, { recursive: true });
  assert.equal(state("pointer", "--run", runId).ok, true);
  const snap = (label) => {
    const s = snapshotLines({ root: W, meta, runId, name: label, parent: base });
    const z = "0".repeat(40);
    for (const l of s.fill(z, z).slice(0, 2)) sh(l, T);
    const tree = sh(s.fill(z, z)[2], T);
    const commit = sh(s.fill(tree, z)[3], T);
    sh(s.fill(tree, commit)[4], T);
    return commit;
  };
  const end0 = snap("end-0");
  write(W, edit);
  const end1 = snap("end-1");
  const end = (checks) => state("end", "--run", runId, "--end0", end0, "--end-last", end1, "--checks", checks);
  const record = (o) => write(path.join(root, "verify", projectSlug(W)), { "last-run.json": JSON.stringify({ format: 1, at: Date.now(), cwd: W, ...o }) });
  return { T, W, root, runId, end0, end1, state, apply, end, record, tree: git(T, "rev-parse", `${end1}^{tree}`), run: () => findRun(root, runId).run };
}

// ------------------------------------------------------------------ 1: files that run code

const RUNS_CODE = [
  ".claude/settings.json", ".claude/settings.local.json", ".claude/hooks/pre.sh", "sub/.claude/settings.json", ".mcp.json", ".codex/hooks.json", ".codex/config.toml", ".cursor/hooks.json", ".cursor/mcp.json",
  ".gemini/settings.json", ".vscode/tasks.json", ".devcontainer/devcontainer.json", ".devcontainer.json", ".mise.toml", "mise.toml", "lefthook.yml", "lefthook.toml", "lefthook.json", ".lefthook-local.yml", ".lefthook/pre-push/x.sh",
  ".huskyrc.json", ".husky/pre-commit", ".simple-git-hooks.json", ".overcommit.yml", ".gitattributes", "docs/.gitattributes", ".env", ".env.local", ".env.production", ".envrc", ".gitmodules", ".githooks/x", ".Claude/Settings.json",
];

test("the list: every file that git, a hook runner, an agent, an editor or the shell runs by itself is on it; ordinary files are not", () => {
  for (const p of RUNS_CODE) assert.ok(configPathReason(p), p);
  for (const p of ["src/index.js", "package.json", "Makefile", ".github/workflows/ci.yml", ".claude/agents/x.md", ".vscode/settings.json", ".env.example", "environment.md", "src/env.js", "hooks/use-x.js", "config.toml", "settings.json", "tasks.json"]) assert.equal(configPathReason(p), null, p);
  for (const p of ["package.json", "web/package.json", "Makefile", "build/rules.mk", ".github/workflows/ci.yml", ".github/actions/x/action.yml", ".gitlab-ci.yml", "Jenkinsfile", ".circleci/config.yml"]) assert.ok(runnableReason(p), p);
  for (const p of ["src/index.js", "docs/package.json.md", "workflows/x.yml"]) assert.equal(runnableReason(p), null, p);
});

test("Apply leaves them out, a tracked core.hooksPath folder too, applies the rest and names what runs on a build or in CI", async () => {
  const r = liveRun({
    files: { "tools/githooks/pre-commit": "#!/bin/sh\n", "package.json": "{}\n" },
    setup: (T) => git(T, "config", "core.hooksPath", "tools/githooks"),
    edit: { "tools/githooks/pre-commit": "#!/bin/sh\necho hi\n", ".claude/settings.json": "{}\n", ".mcp.json": "{}\n", ".env.local": "A=1\n", "package.json": '{"scripts":{}}\n', "Makefile": "all:\n", "a.txt": "b\n" },
  });
  assert.equal(r.end("pass").checks, "pass");
  const out = await r.apply(r.runId);
  assert.equal(out.ok, true, out.error);
  assert.deepEqual(out.leftOut.map((x) => x.path).sort(), [".claude/settings.json", ".env.local", ".mcp.json", "tools/githooks/pre-commit"]);
  assert.deepEqual(out.runnable.map((x) => x.path).sort(), ["Makefile", "package.json"]);
  assert.equal(out.workspace, r.W);
  assert.equal(fs.readFileSync(path.join(r.T, "a.txt"), "utf8"), "b\n");
  assert.equal(fs.readFileSync(path.join(r.T, "tools", "githooks", "pre-commit"), "utf8"), "#!/bin/sh\n");
  for (const p of [".claude/settings.json", ".mcp.json", ".env.local"]) assert.equal(fs.existsSync(path.join(r.T, p)), false, p);
  // the same in an in-place run, from a folder inside the repository
  const ip = begin({ root: r.root, project: path.join(r.T, "tools"), own: ["githooks/pre-commit", "x.js", ".mcp.json"], env: ENV });
  assert.deepEqual(ip.leftOut.map((x) => x.path).sort(), [".mcp.json", "githooks/pre-commit"]);
  // a hooks folder outside the tree is no folder of it; the tree's own top holds hooks only by their names
  git(r.T, "config", "core.hooksPath", path.join(tmp, "elsewhere"));
  assert.equal(hooksFolder(gitRunner(r.T, { env: ENV })), null);
  assert.ok(configPathReason("pre-commit", { hooks: "" }));
  assert.equal(configPathReason("a.txt", { hooks: "" }), null);
});

// ------------------------------------------------------------------ 2 and 4: a false pass

test("`--checks pass` is refused when the engine's record for the same tree is no pass; not-run, another tree and no record are skipped", () => {
  const edit = { "a.txt": "b\n" };
  for (const verdict of ["fail", "incomplete", "counts-unknown", "no-tests"]) {
    const r = liveRun({ edit });
    r.record({ verdict, treeBefore: r.tree });
    assert.match(r.end("pass").error, new RegExp(`--checks pass is refused: the verify engine's record for this tree says ${verdict}\\. End the run with --checks fail`));
    assert.equal(r.run().state, "running", "a refusal ends nothing");
    assert.equal(r.end("fail").checks, "fail");
  }
  for (const rec of [null, { verdict: "pass" }, { verdict: "not-run" }, { verdict: "fail", treeBefore: "f".repeat(40) }, { verdict: "fail", treeBefore: null }, { verdict: "fail", format: 99 }]) {
    const r = liveRun({ edit });
    if (rec) r.record({ treeBefore: r.tree, ...rec });
    assert.equal(r.end("pass").checks, "pass", JSON.stringify(rec));
  }
});

test("a run ends once: fail never becomes pass, and an applied or undone run can't be ended again", async () => {
  const r = liveRun({ edit: { "a.txt": "b\n" } });
  assert.equal(r.end("fail").checks, "fail");
  assert.match(r.end("pass").error, /the run is unapplied: it has ended/);
  assert.equal((await r.apply(r.runId)).held, true);
  assert.equal((await r.apply(r.runId, "--unproved")).ok, true);
  assert.equal((await r.apply("--undo", r.runId)).ok, true);
  assert.match(r.end("pass").error, /the run is applied: it has ended/);
  assert.equal((await r.apply(r.runId)).ok, false);
});

test("`--checks pass` is refused when the run's pointer is gone, damaged or changed at the end, or the run never went live", () => {
  const spoil = {
    gone: (f) => fs.rmSync(f),
    damaged: (f) => fs.writeFileSync(f, "{"),
    widened: (f) => fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, "utf8")), writeRoots: [tmp] })),
    "another run's": (f) => fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, "utf8")), runId: "r999999-abcdef01" })),
  };
  for (const [how, f] of Object.entries(spoil)) {
    const r = liveRun({ edit: { "a.txt": "b\n" } });
    f(pointerFile(r.root, "s-1"));
    assert.match(r.end("pass").error, /pointer is missing or was changed/, how);
    assert.equal(r.end("fail").checks, "fail", how);
  }
  const r = liveRun();
  const early = r.state("init", "--project", r.T, "--session", "s-2", "--preset", "build");
  assert.match(early.error, /already running/);
  r.end("fail");
  const { runId } = r.state("init", "--project", r.T, "--session", "s-2", "--preset", "build");
  assert.match(r.state("end", "--run", runId, "--checks", "pass").error, /never went live/);
});

// ------------------------------------------------------------------ 6, 7, 8 and 3: Apply and undo

test("undo gives a file back the mode it had, and Apply never widens it", { skip: !posix }, async () => {
  const mode = (f) => fs.statSync(f).mode & 0o777;
  const r = liveRun({
    files: { "key.txt": "k\n", "gone.txt": "g\n", "run.sh": "echo\n" },
    setup: (T) => ["key.txt", "gone.txt", "run.sh"].forEach((f) => fs.chmodSync(path.join(T, f), 0o600)),
    edit: { "key.txt": "k2\n", "gone.txt": null, "run.sh": "echo 2\n" },
  });
  r.end("pass");
  assert.equal((await r.apply(r.runId)).written, 3);
  assert.equal(mode(path.join(r.T, "key.txt")), 0o600);
  assert.equal((await r.apply("--undo", r.runId)).restored.length, 3);
  for (const f of ["key.txt", "gone.txt", "run.sh"]) assert.equal(mode(path.join(r.T, f)), 0o600, f);
});

test("an Apply cut short after its first write is recorded, held until undone, and undo takes back what it wrote", async () => {
  const r = liveRun({ files: { "b.txt": "1\n" }, edit: { "a.txt": "a2\n", "b.txt": "2\n", "new.txt": "n\n" } });
  r.end("pass");
  const { file, run } = findRun(r.root, r.runId);
  const runner = gitRunner(r.T, { env: ENV, allow: [...GIT_READ_ONLY, ...GIT_APPLY_WRITES] });
  // the crash: the record is saved, then one file is written and the process is gone
  let saved = null;
  assert.throws(() => applyRun(runner, run, { k: 1, record: (rec) => {
    saved = JSON.parse(JSON.stringify(rec));
    assert.equal(fs.readFileSync(path.join(r.T, "a.txt"), "utf8"), "a\n", "nothing is written before the record");
    throw new Error("crash");
  } }), /crash/);
  assert.equal(saved.pending, true);
  fs.writeFileSync(file, JSON.stringify({ ...run, applies: [saved] }));
  fs.writeFileSync(path.join(r.T, "a.txt"), "a2\n");
  const again = await r.apply(r.runId);
  assert.equal(again.held, true);
  assert.match(again.error, /cut short/);
  const undone = await r.apply("--undo", r.runId);
  assert.deepEqual([undone.ok, undone.restored, undone.left], [true, ["a.txt"], []]);
  assert.equal(fs.readFileSync(path.join(r.T, "a.txt"), "utf8"), "a\n");
  const second = await r.apply(r.runId);
  assert.equal(second.ok, true, second.error);
  assert.equal(second.written, 3);
  assert.equal(r.run().applies.at(-1).pending, undefined, "a finished Apply is no pending one");
});

test("a branch switched since the run began holds the result; the typed apply still takes it", async () => {
  const r = liveRun({ edit: { "a.txt": "b\n" } });
  r.end("pass");
  git(r.T, "switch", "-q", "-c", "other");
  const held = await r.apply(r.runId);
  assert.equal(held.held, true);
  assert.match(held.error, /refs\/heads\/main then, refs\/heads\/other now/);
  assert.equal(fs.readFileSync(path.join(r.T, "a.txt"), "utf8"), "a\n");
  git(r.T, "switch", "-q", "main");
  assert.equal((await r.apply(r.runId)).ok, true);
  const t = liveRun({ edit: { "a.txt": "b\n" } });
  t.end("pass");
  git(t.T, "switch", "-q", "-c", "other");
  assert.equal((await t.apply(t.runId, "--unproved")).ok, true);
});

test("ignored files nothing makes again are named, so the workspace is kept; an install's are not", async () => {
  const r = liveRun({ edit: { "a.txt": "b\n", "node_modules/x/index.js": "x\n", "local.db": "rows\n", ".env": "A=1\n" } });
  r.end("pass");
  const out = await r.apply(r.runId);
  assert.deepEqual(out.ignored.sort(), [".env", "local.db"]);
  assert.equal(out.workspace, r.W);
  const c = liveRun({ edit: { "a.txt": "b\n", "node_modules/x/index.js": "x\n" } });
  c.end("pass");
  const clean = await c.apply(c.runId);
  assert.deepEqual(clean.ignored, []);
  assert.equal(clean.workspace, undefined, "nothing to keep it for");
});

test("the verify tools' folder rule reads the run record `flows state` writes", () => {
  const r = liveRun();
  assert.equal(resolveFlowsCwd(r.runId, r.W, r.T, { env: ENV, root: r.root }).ok, true);
  assert.match(resolveFlowsCwd(r.runId, r.T, r.T, { env: ENV, root: r.root }).error, /not flows run|worktree/);
});

// ------------------------------------------------------------------ the texts

test("texts: worktrees with ignored files are kept, parts are capped with a way on, and a push follows the request", () => {
  const eng = renderPack(loadPack("engineering"));
  assert.match(eng["skills/worktree-lifecycle/SKILL.md"], /status --ignored --short/);
  assert.match(eng["skills/tidy/SKILL.md"], /git status --ignored/);
  const tree = renderClaude(loadSources());
  for (const p of ["build", "fix", "iterate", "parallel"]) {
    assert.match(tree[`skills/${p}/SKILL.md`], /or `ignored` lists files git ignores .* keep the workspace/, p);
    assert.match(tree[`skills/${p}/SKILL.md`], /at most 6 parts per command.*end after the sixth: list the rest as not done, with this same command/, p);
  }
  assert.match(tree["skills/project/SKILL.md"], /at most 6 parts per command\. After the sixth, end: list the parts left and the command that continues, `\/flow:project <plan file>`/);
  const ship = renderPack(loadPack("release"))["skills/ship-it/SKILL.md"];
  assert.match(ship, /push only if it says push/);
  assert.match(ship, /Push only if the user's request says so/);
  assert.doesNotMatch(ship, /never pushes|you never do/);
});
