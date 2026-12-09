// S-VX: verify as model-callable tools (verify_run, verify_trust, verify_status), the cwd gate
// (the project folder or a linked git worktree of its repo), the work-mode gate, worktreeOf in
// the run state, CLAUDE_CODE_SESSION_ID, and "ran, exit 0, counts unknown" (never a pass).
// Every test has a temp HOME and temp repos; the real ~/.agent-daemon is never read.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { driveServer, text } from "../testkit/mcp-client.mjs";
import { cleanup, fixture, git, tempHomeEnv, tmpDir, touch, trustRepo } from "../testkit/verify-fixtures.mjs";
import { verifyRunTool, verifyStatusTool, verifyTrustTool } from "../src/verify/api.mjs";
import { verifyMain, verifyMode } from "../src/verify/cli.mjs";
import { resolveVerifyCwd, worktreeOf } from "../src/verify/worktree.mjs";
import { getRunState, verifyDir } from "../src/verify/state.mjs";
import { lastRunPath } from "../src/verify/status.mjs";
import { noteCurrentSession, writeMode } from "../src/hooks/work-mode.mjs";
import { adRoot } from "../src/ad-root.mjs";
import { parseCounts } from "../src/verify/run.mjs";
import { renderSummary, verdict } from "../src/verify/summary.mjs";
import { TOOLS } from "../src/mcp/tools.mjs";

after(cleanup);

/** A project repo (a node:test fixture) with a linked worktree holding an uncommitted change. */
function repo({ withWorktree = true } = {}) {
  const { env } = tempHomeEnv();
  delete env.AD_VERIFY_MODE;
  delete env.CLAUDE_PROJECT_DIR;
  // The native real path: on Windows it expands 8.3 short names (RUNNER~1), as the gate's paths are.
  const project = fs.realpathSync.native(fixture("js-node-test"));
  let wt = null;
  if (withWorktree) {
    wt = path.join(tmpDir("ad-vx-wt-"), "wt1");
    git(project, ["worktree", "add", "-q", "-b", "wt1", wt, "HEAD"]);
    wt = fs.realpathSync.native(wt);
    touch(wt, "src/math.mjs");
    trustRepo(wt, env);
  }
  trustRepo(project, env);
  return { env, project, wt };
}
const opts = (r) => ({ projectDir: r.project, env: r.env });
const symlinkOk = (target, link) => {
  try {
    fs.symlinkSync(target, link, "dir");
    return true;
  } catch {
    return false; // Windows without the privilege
  }
};
const lastRunFile = (cwd, env) => lastRunPath(cwd, { env });
const ran = (t) => /^verdict: /m.test(t);
const modeFile = (env, session) => path.join(adRoot({ env }), "state", "work-modes", `${crypto.createHash("sha256").update(session).digest("hex").slice(0, 32)}.json`);

/* ------------------------------------------------------------------ the cwd gate */

test("cwd gate: the project folder, and a linked worktree of the same repo, pass", () => {
  const r = repo();
  assert.deepEqual(resolveVerifyCwd(undefined, r.project, { env: r.env }), { ok: true, dir: r.project, worktree: false });
  assert.deepEqual(resolveVerifyCwd("", r.project, { env: r.env }), { ok: true, dir: r.project, worktree: false });
  assert.deepEqual(resolveVerifyCwd(r.project, r.project, { env: r.env }), { ok: true, dir: r.project, worktree: false });
  assert.deepEqual(resolveVerifyCwd(r.wt, r.project, { env: r.env }), { ok: true, dir: r.wt, worktree: true });
  // a path that wanders and comes back is the same folder
  assert.equal(resolveVerifyCwd(path.join(r.project, "src", ".."), r.project, { env: r.env }).ok, true);
  // asked from the worktree's side, the main folder is a work tree of the same repo
  assert.equal(resolveVerifyCwd(r.project, r.wt, { env: r.env }).ok, true);
});

test("cwd gate: traversal and look-alike paths are refused, each at its own check", () => {
  const r = repo();
  const other = fixture("js-node-test");
  const NOT_MINE = /not a work tree of this project's repository/;
  const refused = (cwd, why, reason) => {
    const res = resolveVerifyCwd(cwd, r.project, { env: r.env });
    assert.equal(res.ok, false, `${why}: ${JSON.stringify(cwd)} must be refused`);
    assert.match(res.error, /^cwd refused: /);
    if (reason) assert.match(res.error, reason, `${why}: refused at the wrong check`);
  };
  refused(other, "another repo, absolute", NOT_MINE);
  refused(path.relative(r.project, other), "another repo, relative to the project", NOT_MINE);
  refused(path.join(r.project, "..", "..", path.basename(path.dirname(other)), "js-node-test"), "another repo through ..", NOT_MINE);
  refused(path.join(r.wt, "..", ".."), "the folders above a worktree", NOT_MINE);
  refused("..", "the parent of the project", NOT_MINE);
  refused("/", "the filesystem root", NOT_MINE);
  refused(path.join(r.project, "src"), "a subfolder of the project", /not the top of a work tree/);
  refused(path.join(r.wt, "test"), "a subfolder of a worktree", /not the top of a work tree/);
  refused(path.join(r.project, ".git"), "the git folder");
  refused(path.join(r.project, "nope-not-here"), "a folder that does not exist", /not an existing folder/);
  refused(path.join(r.project, "package.json"), "a file", /not an existing folder/);
  refused(`${r.project}\0${other}`, "a NUL", /not a folder path/);
  refused(`${r.project}\n${other}`, "a newline", /not a folder path/);
  refused("x".repeat(2000), "too long", /not a folder path/);
  for (const bad of [42, true, ["a"], { a: 1 }]) refused(bad, "not a string", /not a folder path/);
  // a relative path is read from the project's folder, not from this process's
  assert.deepEqual(resolveVerifyCwd(path.relative(r.project, r.wt), r.project, { env: r.env }), { ok: true, dir: r.wt, worktree: true });
  assert.deepEqual(resolveVerifyCwd(".", r.project, { env: r.env }), { ok: true, dir: r.project, worktree: false });
});

test("cwd gate: a symlink to another repo is refused, one to the project or a worktree resolves to it", (t) => {
  const r = repo();
  const other = fixture("js-node-test");
  const links = tmpDir("ad-vx-links-");
  if (!symlinkOk(other, path.join(links, "to-other"))) return t.skip("no symlinks here");
  fs.symlinkSync(r.project, path.join(links, "to-project"), "dir");
  fs.symlinkSync(r.wt, path.join(links, "to-wt"), "dir");
  assert.equal(resolveVerifyCwd(path.join(links, "to-other"), r.project, { env: r.env }).ok, false);
  // a link planted inside the project that leads out
  fs.symlinkSync(other, path.join(r.project, "escape"), "dir");
  assert.equal(resolveVerifyCwd("escape", r.project, { env: r.env }).ok, false);
  // "escape/.." is read lexically (the project itself), never as the other repo's parent
  assert.deepEqual(resolveVerifyCwd(path.join(r.project, "escape", ".."), r.project, { env: r.env }), { ok: true, dir: r.project, worktree: false });
  assert.equal(resolveVerifyCwd(path.join(links, "to-project"), r.project, { env: r.env }).ok, true);
  assert.deepEqual(resolveVerifyCwd(path.join(links, "to-wt"), r.project, { env: r.env }), { ok: true, dir: r.wt, worktree: true });
});

test("cwd gate: a clone, a stranger and a forged worktree pointer are not worktrees of the project", () => {
  const r = repo();
  const forgedDir = path.join(tmpDir("ad-vx-forged-"), "forged");
  fs.mkdirSync(forgedDir);
  // The pointer file of the real worktree, copied: git still resolves the same common dir from here.
  fs.copyFileSync(path.join(r.wt, ".git"), path.join(forgedDir, ".git"));
  assert.match(fs.readFileSync(path.join(forgedDir, ".git"), "utf8"), /^gitdir: /);
  assert.match(resolveVerifyCwd(forgedDir, r.project, { env: r.env }).error, /does not list it as a worktree/, "same common dir and its own top, but not listed by git worktree list");
  // A pointer into the project's git folder that names no worktree.
  const ghost = path.join(tmpDir("ad-vx-ghost-"), "ghost");
  fs.mkdirSync(ghost);
  fs.writeFileSync(path.join(ghost, ".git"), `gitdir: ${path.join(r.project, ".git", "worktrees", "ghost")}\n`);
  assert.match(resolveVerifyCwd(ghost, r.project, { env: r.env }).error, /not a work tree of this project's repository/);
  // A clone of the project: the same files, another repository.
  const clone = path.join(tmpDir("ad-vx-clone-"), "clone");
  git(path.dirname(clone), ["clone", "-q", r.project, clone]);
  assert.match(resolveVerifyCwd(clone, r.project, { env: r.env }).error, /not a work tree of this project's repository/);
  // A plain folder, no git at all.
  assert.match(resolveVerifyCwd(tmpDir("ad-vx-plain-"), r.project, { env: r.env }).error, /not a work tree of this project's repository/);
});

test("cwd gate: a project that is not a git repo has no worktrees, and a missing project refuses everything", () => {
  const { env } = tempHomeEnv();
  const plain = tmpDir("ad-vx-notgit-");
  assert.equal(resolveVerifyCwd(undefined, plain, { env }).ok, true);
  assert.equal(resolveVerifyCwd(tmpDir("ad-vx-notgit2-"), plain, { env }).ok, false);
  assert.equal(resolveVerifyCwd(undefined, path.join(plain, "gone"), { env }).ok, false);
  assert.equal(resolveVerifyCwd(plain, "", { env }).ok, false);
});

test("the three tools refuse a foreign cwd before reading or running anything", async () => {
  const r = repo();
  const other = fixture("js-node-test");
  touch(other, "src/math.mjs");
  const before = fs.existsSync(path.join(adRoot({ env: r.env }), "verify")) ? fs.readdirSync(path.join(adRoot({ env: r.env }), "verify")) : [];
  for (const out of [await verifyRunTool({ cwd: other }, opts(r)), await verifyTrustTool({ cwd: other, mutate: true }, opts(r)), verifyStatusTool({ cwd: other }, opts(r))]) {
    assert.match(out, /^cwd refused: /);
    assert.doesNotMatch(out, /verdict:/);
  }
  const after_ = fs.existsSync(path.join(adRoot({ env: r.env }), "verify")) ? fs.readdirSync(path.join(adRoot({ env: r.env }), "verify")) : [];
  assert.deepEqual(after_, before, "no verify state was created for the foreign repo");
});

/* ------------------------------------------------------------------ verify_run */

test("verify_run: a run in a linked worktree writes worktreeOf and its own state; status sees it", async () => {
  const r = repo();
  const out = await verifyRunTool({ cwd: r.wt, session: "flow-1" }, opts(r));
  assert.match(out, /^verdict: pass$/m);
  assert.match(out, /^counts: \d+ passed, 0 failed, \d+ skipped$/m);
  assert.match(out, /\(linked worktree\)/);
  assert.match(out, /^budget: agent \(60 s\)/m);
  assert.match(out, /^session: flow-1$/m);
  const state = getRunState(r.wt, "flow-1", { env: r.env });
  assert.equal(state.verdict, "pass");
  assert.equal(state.worktreeOf, r.project, "the main work tree of the repo");
  const last = JSON.parse(fs.readFileSync(lastRunFile(r.wt, r.env), "utf8"));
  assert.equal(last.worktreeOf, r.project);
  assert.equal(worktreeOf(r.wt, r.env), r.project);
  // the worktree's run lives under the worktree's own folder, not the project's
  assert.notEqual(verifyDir(r.wt, { env: r.env }), verifyDir(r.project, { env: r.env }));
  assert.ok(!fs.existsSync(lastRunFile(r.project, r.env)));
  // status with cwd = the worktree
  assert.match(verifyStatusTool({ cwd: r.wt, session: "flow-1" }, opts(r)), /^Last verify run: PASS /);
  assert.match(verifyStatusTool({ cwd: r.wt, session: "someone-else" }, opts(r)), /^Last verify run: PASS /, "falls back to the worktree's last run");
  // status with no cwd: the project has no run of its own, and says where the newest one is
  const project = verifyStatusTool({}, opts(r));
  assert.match(project, /^No verify run for /);
  assert.match(project, new RegExp(`Latest run in worktree ${r.wt.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")}: PASS `));
  // with a cwd given, the worktree line is not added
  assert.doesNotMatch(verifyStatusTool({ cwd: r.project }, opts(r)), /Latest run in worktree/);
});

test("verify_status: a worktree run whose worktreeOf names another repo is not listed", async () => {
  const r = repo();
  await verifyRunTool({ cwd: r.wt }, opts(r));
  const f = lastRunFile(r.wt, r.env);
  const run = JSON.parse(fs.readFileSync(f, "utf8"));
  fs.writeFileSync(f, JSON.stringify({ ...run, worktreeOf: path.join(path.dirname(r.project), "elsewhere") }));
  assert.doesNotMatch(verifyStatusTool({}, opts(r)), /Latest run in worktree/);
  fs.writeFileSync(f, JSON.stringify({ ...run, worktreeOf: undefined }));
  assert.doesNotMatch(verifyStatusTool({}, opts(r)), /Latest run in worktree/, "a run from before worktreeOf is not guessed at");
});

test("verify_run: a project run records worktreeOf as itself, and a non-git project as null", async () => {
  const r = repo({ withWorktree: false });
  touch(r.project, "src/math.mjs");
  await verifyRunTool({}, opts(r));
  assert.equal(JSON.parse(fs.readFileSync(lastRunFile(r.project, r.env), "utf8")).worktreeOf, r.project);
  const plain = fixture("js-node-test", { commit: false });
  const { env } = tempHomeEnv();
  trustRepo(plain, env);
  await verifyRunTool({}, { projectDir: plain, env });
  assert.equal(JSON.parse(fs.readFileSync(lastRunFile(plain, env), "utf8")).worktreeOf, null);
});

test("verify_run: only the agent budget; an unknown or bad budget and session are refused", async () => {
  const r = repo({ withWorktree: false });
  for (const budget of ["full", "nonstop", 5, {}]) assert.match(await verifyRunTool({ budget }, opts(r)), /agent budget only/);
  assert.match(await verifyRunTool({ session: "a b;rm" }, opts(r)), /^session must be a short id/);
  assert.match(await verifyRunTool({ session: "x".repeat(200) }, opts(r)), /^session must be a short id/);
  assert.deepEqual(fs.readdirSync(path.join(adRoot({ env: r.env }), "verify")).filter((n) => n !== "trusted-repos.json"), [], "nothing ran (only the trust record is there)");
  assert.ok(TOOLS.find((t) => t.name === "verify_run").inputSchema.properties.budget.enum.join() === "agent");
});

test("session: CLAUDE_CODE_SESSION_ID is read when there is no session argument; the argument and AD_SESSION_ID come first", async () => {
  const r = repo({ withWorktree: false });
  touch(r.project, "src/math.mjs");
  const run = async (env, args = {}) => /^session: (.+)$/m.exec(await verifyRunTool(args, { projectDir: r.project, env }))[1];
  assert.equal(await run({ ...r.env, CLAUDE_CODE_SESSION_ID: "from-claude-code" }), "from-claude-code");
  assert.equal(await run({ ...r.env, CLAUDE_CODE_SESSION_ID: "from-claude-code" }, { session: "from-arg" }), "from-arg");
  assert.equal(await run({ ...r.env, CLAUDE_CODE_SESSION_ID: "from-claude-code", AD_SESSION_ID: "from-ad" }), "from-ad");
  assert.equal(await run({ ...r.env, CLAUDE_CODE_SESSION_ID: "  " }), "cli");
  assert.equal(await run(r.env), "cli");
  assert.equal(getRunState(r.project, "from-claude-code", { env: r.env }).verdict, "pass");
});

test("session: the CLI reads CLAUDE_CODE_SESSION_ID too", async () => {
  const r = repo({ withWorktree: false });
  touch(r.project, "src/math.mjs");
  const lines = [];
  const code = await verifyMain(["run", "--cwd", r.project, "--json"], { out: (l) => lines.push(l), err: () => {}, env: { ...r.env, CLAUDE_CODE_SESSION_ID: "cli-sees-it" } });
  assert.equal(code, 0);
  assert.equal(getRunState(r.project, "cli-sees-it", { env: r.env }).verdict, "pass");
  const explicit = await verifyMain(["run", "--cwd", r.project, "--json", "--session", "explicit"], { out: () => {}, err: () => {}, env: { ...r.env, CLAUDE_CODE_SESSION_ID: "cli-sees-it" } });
  assert.equal(explicit, 0);
  assert.equal(getRunState(r.project, "explicit", { env: r.env }).verdict, "pass");
});

/* ------------------------------------------------------------------ the work-mode gate */

test("mode matrix: read-only and plan-only run nothing, however the mode reaches the tool; the others run the agent budget", async () => {
  const channels = {
    "AD_SESSION_ID": (r, s) => ({ env: { ...r.env, AD_SESSION_ID: s }, args: {} }),
    "CLAUDE_CODE_SESSION_ID": (r, s) => ({ env: { ...r.env, CLAUDE_CODE_SESSION_ID: s }, args: {} }),
    "the session the prompt hook noted for the project": (r, s) => {
      noteCurrentSession(s, r.project, { root: adRoot({ env: r.env }) });
      return { env: r.env, args: {} };
    },
    "a session the caller names": (r, s) => ({ env: r.env, args: { session: s } }),
  };
  const modes = [
    [[], true], [["guided"], true], [["part-by-part"], true], [["nonstop"], true], [["parallel"], true],
    [["read-only"], false], [["plan-only"], false], [["read-only", "nonstop"], false], [["plan-only", "guided"], false],
  ];
  for (const [channel, via] of Object.entries(channels)) {
    for (const [list, runs] of modes) {
      const r = repo({ withWorktree: false });
      touch(r.project, "src/math.mjs");
      const s = `sess-${channel.length}-${list.join("_") || "auto"}`;
      writeMode(s, list, "user", { root: adRoot({ env: r.env }) });
      const { env, args } = via(r, s);
      const out = await verifyRunTool(args, { projectDir: r.project, env });
      const label = `${channel} / ${list.join("+") || "auto"}`;
      if (runs) {
        assert.ok(ran(out), `${label}: should run\n${out}`);
        assert.match(out, /^budget: agent \(60 s\)/m, label);
        assert.equal(JSON.parse(fs.readFileSync(lastRunFile(r.project, r.env), "utf8")).budget, "agent", `${label}: the run's own budget`);
        assert.match(out, /^- Budget: agent \(60 s\)$/m, `${label}: the plan is the agent plan`);
        assert.doesNotMatch(out, /Budget: full/, label);
      } else {
        assert.match(out, /^verdict: not-run /, label);
        assert.match(out, /This is not a pass\./, label);
        assert.ok(!fs.existsSync(lastRunFile(r.project, r.env)), `${label}: wrote a run`);
        assert.ok(!fs.existsSync(path.join(verifyDir(r.project, { env: r.env }), "evidence")), `${label}: wrote evidence`);
      }
    }
  }
});

test("mode gate: the caller can only tighten: a named read-only session blocks, a named auto session does not loosen the server's own", async () => {
  const r = repo({ withWorktree: false });
  touch(r.project, "src/math.mjs");
  const root = adRoot({ env: r.env });
  writeMode("server-own", ["read-only"], "user", { root });
  const env = { ...r.env, CLAUDE_CODE_SESSION_ID: "server-own" };
  // asking under a different, unrestricted session id does not lift the server's read-only
  assert.match(await verifyRunTool({ session: "fresh-session" }, { projectDir: r.project, env }), /^verdict: not-run /);
  assert.match(await verifyRunTool({ session: "server-own" }, { projectDir: r.project, env }), /^verdict: not-run /);
  // and naming a read-only session tightens an unrestricted server
  writeMode("named", ["plan-only"], "user", { root });
  assert.match(await verifyRunTool({ session: "named" }, opts(r)), /^verdict: not-run /);
  assert.ok(ran(await verifyRunTool({ session: "unrelated" }, opts(r))));
});

test("mode gate: a worktree run obeys the mode the hook noted for the project; a corrupt record runs nothing", async () => {
  const r = repo();
  const root = adRoot({ env: r.env });
  writeMode("hooked", ["read-only"], "user", { root });
  noteCurrentSession("hooked", r.project, { root });
  assert.match(await verifyRunTool({ cwd: r.wt }, opts(r)), /^verdict: not-run /);
  const r2 = repo();
  writeMode("broken", ["guided"], "user", { root: adRoot({ env: r2.env }) });
  fs.writeFileSync(modeFile(r2.env, "broken"), "{ not json");
  assert.match(await verifyRunTool({ cwd: r2.wt, session: "broken" }, opts(r2)), /^verdict: not-run .*unreadable/s);
});

test("mode gate: a user-set nonstop does not widen a tool call; --mode only tightens", () => {
  const { env } = tempHomeEnv();
  writeMode("ns", ["nonstop"], "user", { root: adRoot({ env }) });
  const cwd = tmpDir("ad-vx-mode-");
  assert.equal(verifyMode({ cwd, session: "ns", env }).budget, "full", "the CLI's nonstop is the full plan");
  assert.equal(verifyMode({ cwd, session: "none", override: "nonstop", env }).budget, null, "--mode nonstop grants nothing");
  assert.equal(verifyMode({ cwd, session: "none", override: "read-only", env }).runs, false, "--mode read-only tightens");
  assert.equal(verifyMode({ cwd, session: "ns", override: "loop", env }).budget, "full", "--mode adds to the session's own mode");
  assert.equal(verifyMode({ cwd, session: "ns", override: "guided", env }).budget, null, "guided tightens a session's nonstop");
  assert.equal(verifyMode({ cwd, session: "none", env, also: ["ns"] }).budget, "full", "a named extra session counts");
  // the CLI's own session: --session, AD_SESSION_ID, then CLAUDE_CODE_SESSION_ID
  writeMode("ro-cc", ["read-only"], "user", { root: adRoot({ env }) });
  assert.equal(verifyMode({ cwd, env: { ...env, CLAUDE_CODE_SESSION_ID: "ro-cc" } }).runs, false, "CLAUDE_CODE_SESSION_ID names the session");
  assert.equal(verifyMode({ cwd, env: { ...env, CLAUDE_CODE_SESSION_ID: "ro-cc", AD_SESSION_ID: "other" } }).runs, true, "AD_SESSION_ID comes first");
});

test("verify_trust: mutation is skipped in read-only and plan-only; the flags are still computed", async () => {
  const r = repo();
  const t = path.join(r.wt, "test", fs.readdirSync(path.join(r.wt, "test"))[0]);
  fs.writeFileSync(t, fs.readFileSync(t, "utf8").replace(/\btest\(/, "test.skip("));
  writeMode("ro", ["read-only"], "user", { root: adRoot({ env: r.env }) });
  const env = { ...r.env, CLAUDE_CODE_SESSION_ID: "ro" };
  const out = await verifyTrustTool({ cwd: r.wt, mutate: true }, { projectDir: r.project, env });
  assert.match(out, /trust flag/);
  assert.match(out, /skip/i);
  assert.match(out, /Mutation: skipped — work mode read-only/);
});

/* ------------------------------------------------------------------ verify_trust */

test("verify_trust: base goes through resolveCommit; mutation only when asked, and nothing is downloaded", async () => {
  const r = repo();
  const t = path.join(r.wt, "test", fs.readdirSync(path.join(r.wt, "test"))[0]);
  fs.writeFileSync(t, fs.readFileSync(t, "utf8").replace(/\btest\(/, "test.skip("));
  const plain = await verifyTrustTool({ cwd: r.wt }, opts(r));
  assert.match(plain, /# Verify trust/);
  assert.match(plain, /skip-added/);
  assert.match(plain, /Mutation: skipped — --no-mutate/, "mutate defaults to off");
  const asked = await verifyTrustTool({ cwd: r.wt, mutate: true }, opts(r));
  assert.match(asked, /Mutation: (not-set-up|skipped|error)/, "no tool here: reported, not installed");
  assert.doesNotMatch(asked, /Mutation \(/);
  // a snapshot commit as base: the worktree's change shows against it
  const snap = git(r.wt, ["rev-parse", "HEAD"]).trim();
  assert.match(await verifyTrustTool({ cwd: r.wt, base: snap }, opts(r)), /skip-added/);
  // refs that are not commits, and refs that look like options
  for (const base of ["refs/flows/nope", "-x", "--output=/tmp/x", "HEAD\nmore", "x".repeat(300), 7]) {
    const out = await verifyTrustTool({ cwd: r.wt, base }, opts(r));
    assert.match(out, /^verify trust: /, JSON.stringify(base));
    assert.doesNotMatch(out, /# Verify trust/);
  }
  assert.match(await verifyTrustTool({ cwd: r.wt, mutate: "yes" }, opts(r)), /mutate must be true or false/);
});

test("scrub: a secret-shaped argument is not echoed back", async () => {
  const r = repo({ withWorktree: false });
  const token = `ghp_${"a1B2c3D4e5".repeat(4).slice(0, 36)}`;
  const out = [await verifyTrustTool({ base: token }, opts(r)), await verifyRunTool({ budget: token }, opts(r))];
  for (const o of out) assert.doesNotMatch(o, new RegExp(token));
});

/* ------------------------------------------------------------------ counts unknown, count parsing */

function plainNodeRepo(testBody) {
  const { env } = tempHomeEnv();
  const dir = path.join(tmpDir("ad-vx-plain-test-"), "plain");
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "plain", private: true, scripts: { test: "node test.js" } }));
  fs.writeFileSync(path.join(dir, "test.js"), testBody);
  fs.writeFileSync(path.join(dir, "index.js"), "module.exports = 1;\n");
  git(dir, ["init", "-q"]);
  git(dir, ["add", "-A"]);
  git(dir, ["commit", "-q", "-m", "base"]);
  fs.appendFileSync(path.join(dir, "index.js"), "// changed\n");
  trustRepo(dir, env);
  return { env, dir };
}

test("a plain `node test.js` with no parsable counts: ran, exit 0, counts unknown; not INCOMPLETE, never a pass", async () => {
  const { env, dir } = plainNodeRepo("require('./index.js'); console.log('all good');\n");
  const out = await verifyRunTool({ session: "plain" }, { projectDir: dir, env });
  assert.match(out, /^verdict: counts-unknown /m);
  assert.match(out, /^counts: unknown$/m);
  assert.match(out, /Ran, exit 0, counts unknown\./);
  assert.match(out, /tests ran, counts unknown, exit 0/);
  assert.match(out, /This is not a pass\./);
  assert.doesNotMatch(out, /incomplete/i);
  assert.doesNotMatch(out, /All selected checks passed/);
  assert.doesNotMatch(out, /^verdict: pass/m);
  assert.match(verifyStatusTool({ session: "plain" }, { projectDir: dir, env }), /^Last verify run: RAN, EXIT 0, COUNTS UNKNOWN .*This is not a pass\./);
  // the same program that prints a TAP plan and points is counted
  fs.writeFileSync(path.join(dir, "test.js"), "console.log('TAP version 13');console.log('ok 1 - a');console.log('ok 2 - b');console.log('1..2');\n");
  const counted = await verifyRunTool({ session: "tap" }, { projectDir: dir, env });
  assert.match(counted, /^verdict: pass$/m);
  assert.match(counted, /^counts: 2 passed, 0 failed, 0 skipped$/m);
});

test("verdict: counts-unknown is its own verdict; a skipped test step stays incomplete and wins over it", () => {
  const plan = { budget: "agent", skipped: [], noTests: [], techniques: [{ id: "unit-tests" }] };
  const unknown = [{ id: "unit-tests", status: "pass", counts: null }];
  assert.equal(verdict(plan, unknown), "counts-unknown");
  assert.match(renderSummary({ plan, results: unknown }), /Ran, exit 0, counts unknown\./);
  assert.equal(verdict(plan, [...unknown, { id: "unit-tests", status: "skip", reason: "x" }]), "incomplete");
  assert.equal(verdict(plan, [{ id: "unit-tests", status: "pass", counts: { passed: 1, failed: 0, skipped: 0, total: 1 } }]), "pass");
  assert.equal(verdict(plan, [{ id: "unit-tests", status: "fail", counts: null }]), "fail");
});

test("parseCounts: node:test (TAP summary), plain TAP, cargo, go -v and bun", () => {
  // node --test --test-reporter=tap
  assert.deepEqual(parseCounts("TAP version 13\nok 1 - a\n    ---\n    duration_ms: 0.5\n    ...\nok 2 - b\n1..2\n# tests 2\n# suites 0\n# pass 2\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms 40\n"), { passed: 2, failed: 0, skipped: 0, total: 2, runner: "node:test" });
  // tape / tap without a summary: top-level points, directives
  assert.deepEqual(parseCounts("TAP version 13\nok 1 - one\nnot ok 2 - two\n  ---\n  at: x\n  ...\nok 3 - three # SKIP later\nok 4 - four # TODO soon\n    ok 1 - nested subtest\n1..4\n"), { passed: 1, failed: 1, skipped: 2, total: 4, runner: "tap" });
  assert.equal(parseCounts("ok\nok done\nnot ok at all\n"), null, "a bare ok line is not a TAP point");
  assert.deepEqual(parseCounts("running 3 tests\ntest a ... ok\n\ntest result: ok. 3 passed; 0 failed; 1 ignored; 0 measured; 0 filtered out; finished in 0.00s\n\n   Doc-tests x\ntest result: FAILED. 2 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.01s\n"), { passed: 5, failed: 1, skipped: 1, total: 7, runner: "cargo" });
  assert.deepEqual(parseCounts("=== RUN   TestA\n--- PASS: TestA (0.00s)\n=== RUN   TestB\n--- FAIL: TestB (0.00s)\n    --- FAIL: TestB/sub (0.00s)\n--- SKIP: TestC (0.00s)\nFAIL\n"), { passed: 1, failed: 1, skipped: 1, total: 3, runner: "go" });
  assert.deepEqual(parseCounts("bun test v1.1\n\n 4 pass\n 1 fail\n 2 skip\nRan 7 tests across 2 files. [12.00ms]\n"), { passed: 4, failed: 1, skipped: 2, total: 7, runner: "bun" });
  assert.equal(parseCounts("all good\n"), null);
});

/* ------------------------------------------------------------------ over the wire */

test("MCP: the three tools are listed with closed schemas; verify_run is marked as a write; a foreign cwd is refused over stdio", async () => {
  const r = repo();
  const other = fixture("js-node-test");
  const env = { ...r.env, AD_MEMORY_DB: undefined, AD_MEMORY_PROJECT: undefined, CLAUDE_PROJECT_DIR: undefined };
  const INIT = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } };
  const call = (id, name, args) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });
  const args = ["--project", r.project, "--host", "claude-code"];
  // The run first (calls on one connection overlap), then what reads its state.
  const first = await driveServer(env, [INIT, { jsonrpc: "2.0", id: 2, method: "tools/list" }, call(3, "verify_run", { cwd: other }), call(4, "verify_run", { cwd: r.wt, session: "wire" })], 120000, { args });
  const second = await driveServer(env, [INIT, call(5, "verify_status", { cwd: r.wt, session: "wire" }), call(6, "verify_status", {}), call(7, "verify_trust", { cwd: r.wt }), call(8, "verify_trust", { cwd: other })], 120000, { args });
  const res = { ...first, ...second };
  const tools = res[2].result.tools;
  for (const name of ["verify_run", "verify_trust", "verify_status"]) {
    const tool = tools.find((x) => x.name === name);
    assert.ok(tool, name);
    assert.equal(tool.inputSchema.additionalProperties, false, name);
    assert.ok(tool.inputSchema.properties.cwd, name);
  }
  assert.equal(tools.find((x) => x.name === "verify_run").annotations.readOnlyHint, false);
  assert.equal(tools.find((x) => x.name === "verify_trust").annotations.readOnlyHint, false);
  assert.equal(tools.find((x) => x.name === "verify_status").annotations.readOnlyHint, true);
  assert.match(text(res[3]), /^cwd refused: /);
  assert.match(text(res[4]), /^verdict: pass$/m);
  assert.match(text(res[5]), /^Last verify run: PASS /);
  assert.match(text(res[6]), /^No verify run for .*\nLatest run in worktree /s, "a worktree run is visible from the project");
  assert.match(text(res[7]), /# Verify trust/);
  assert.match(text(res[8]), /^cwd refused: /);
});

test("MCP: an unbound server runs and trusts nothing", async () => {
  const { env, home } = tempHomeEnv();
  // The folder sits INSIDE the temp home: the walk up for a project marker stops at the home. A temp folder beside it would walk on up
  // (on Windows the temp folder is under the real profile, whose own .agent-daemon is a marker) and bind a project.
  const cwd = fs.mkdtempSync(path.join(home, "cwd-"));
  const envNoProject = { ...env, AD_MEMORY_DB: undefined, AD_MEMORY_PROJECT: undefined, CLAUDE_PROJECT_DIR: undefined };
  const INIT = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } };
  const res = await driveServer(envNoProject, [INIT, { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "verify_run", arguments: {} } }, { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "verify_trust", arguments: {} } }], 20000, { cwd });
  assert.match(text(res[2]), /isn't bound to a project/);
  assert.match(text(res[3]), /isn't bound to a project/);
});
