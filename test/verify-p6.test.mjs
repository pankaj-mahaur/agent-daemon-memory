// P6: the trust verb, the work-mode matrix (plan D13) and the verify-plan / verify-trust commands.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fixture, touch, tempHomeEnv, cleanup, git, trustRepo } from "../testkit/verify-fixtures.mjs";
import { verifyMain, verifyMode } from "../src/verify/cli.mjs";
import { writeMode, noteCurrentSession } from "../src/hooks/work-mode.mjs";
import { COMMANDS, COMMAND_HOSTS, VERIFY_COMMANDS, renderCommandSkill } from "../src/memory-install/command-skills.mjs";

after(cleanup);

const run = async (argv, env) => {
  const lines = [];
  const errs = [];
  const code = await verifyMain(argv, { out: (l) => lines.push(l), err: (l) => errs.push(l), env });
  return { code, out: lines.join("\n"), err: errs.join("\n") };
};

test("trust: a clean diff has no flags; a weakened test is flagged and exits 1 (temp home)", async () => {
  const { env } = tempHomeEnv();
  const dir = fixture("js-node-test");
  trustRepo(dir, env);
  touch(dir, "src/math.mjs");
  let r = await run(["trust", "--cwd", dir, "--no-mutate"], env);
  assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /No trust flags/);
  assert.match(r.out, /Mutation: skipped/);
  assert.match(r.out, /Work mode: auto/);
  const testFile = fs.readdirSync(path.join(dir, "test")).find((f) => f.endsWith(".mjs") || f.endsWith(".js"));
  const p = path.join(dir, "test", testFile);
  fs.writeFileSync(p, fs.readFileSync(p, "utf8").replace(/\btest\(/, "test.skip("));
  r = await run(["trust", "--cwd", dir, "--no-mutate", "--json"], env);
  assert.equal(r.code, 1, r.out);
  const j = JSON.parse(r.out);
  assert.ok(j.flags.length >= 1, r.out);
  assert.deepEqual(j.files, [`test/${testFile}`]);
});

test("trust: without a mutation tool, mutation reports not set up, never a pass, and downloads nothing", async () => {
  const { env } = tempHomeEnv();
  const dir = fixture("js-node-test");
  trustRepo(dir, env);
  touch(dir, "src/math.mjs", "export const extra = 1;\n");
  const r = await run(["trust", "--cwd", dir, "--json"], env);
  const j = JSON.parse(r.out);
  assert.notEqual(j.mutation.status, "ok");
  assert.ok(!fs.existsSync(path.join(dir, "node_modules")), "nothing installed");
});

test("modes matrix: read-only and plan-only run nothing, auto keeps the agent budget, nonstop runs the full plan", async () => {
  const { env } = tempHomeEnv();
  const dir = fixture("js-node-test");
  trustRepo(dir, env);
  touch(dir, "src/math.mjs");
  for (const [mode, runs, budget] of [["read-only", false, "agent"], ["plan-only", false, "agent"], ["auto", true, "agent"], ["nonstop", true, "full"]]) {
    // nonstop comes from the user's session mode record, never from the passed --mode or the environment.
    if (mode === "nonstop") writeMode("ns", ["nonstop"], "user", { root: env.AD_ROOT });
    const args = mode === "nonstop" ? ["--session", "ns"] : ["--mode", mode];
    const menv = env;
    const r = await run(["run", "--cwd", dir, ...args, "--json"], menv);
    const j = JSON.parse(r.out);
    if (runs) {
      assert.equal(j.mode, mode === "auto" ? "auto" : mode);
      assert.equal(j.plan.budget, budget, `${mode}: budget`);
      assert.ok(j.results.length > 0, `${mode}: ran checks`);
    } else {
      assert.equal(j.mode.runs, false, `${mode}: runs nothing`);
      assert.equal(j.results, undefined);
    }
    const t = await run(["run", "--cwd", dir, ...args], menv);
    assert.match(t.out, new RegExp(`Work mode: ${mode}`), `${mode}: the summary names the mode`);
    if (!runs) assert.match(t.out, /Ran nothing: work mode .* not a pass/);
  }
  const t = await run(["trust", "--cwd", dir, "--mode", "read-only", "--json"], env);
  assert.match(JSON.parse(t.out).mutation.detail, /runs no repo scripts/);
});

test("modes: the session's recorded mode is read (by session id, then the project's current session)", () => {
  const { env } = tempHomeEnv();
  const root = env.AD_ROOT;
  const dir = fixture("js-node-test");
  assert.equal(verifyMode({ cwd: dir, env }).label, "auto");
  writeMode("sess-a", ["read-only"], "user", { root });
  assert.equal(verifyMode({ cwd: dir, session: "sess-a", env }).runs, false);
  assert.equal(verifyMode({ cwd: dir, env: { ...env, AD_SESSION_ID: "sess-a" } }).label, "read-only");
  writeMode("sess-b", ["nonstop"], "user", { root });
  noteCurrentSession("sess-b", dir, { root });
  const m = verifyMode({ cwd: dir, env });
  assert.equal(m.label, "nonstop");
  assert.equal(m.budget, "full");
});

test("commands: verify-plan and verify-trust render for both hosts with the engine-absent message", () => {
  assert.ok(COMMANDS.includes("verify-plan") && COMMANDS.includes("verify-trust"));
  assert.equal(VERIFY_COMMANDS["verify-plan"], "plan");
  assert.equal(VERIFY_COMMANDS["verify-trust"], "trust");
  for (const host of COMMAND_HOSTS) {
    for (const c of ["verify-plan", "verify-trust"]) {
      const files = renderCommandSkill(host, c, { version: "9.9.9", launcher: "/x/launcher.mjs" });
      const skill = files.find((f) => f.path === "SKILL.md").text;
      assert.match(skill, new RegExp(`verify(\\.mjs")? ${VERIFY_COMMANDS[c]}\\b`), `${host} ${c}`);
      assert.match(skill, /The verification engine is not installed yet/);
    }
  }
});

void git;

test("trust: --base goes through resolveCommit; an option-like or unknown ref is refused (exit 2)", async () => {
  const { env } = tempHomeEnv();
  const dir = fixture("js-node-test");
  trustRepo(dir, env);
  for (const bad of ["--output=/tmp/x", "no-such-ref"]) {
    const r = await run(["trust", "--cwd", dir, "--no-mutate", "--base", bad], env);
    assert.equal(r.code, 2, `${bad}: ${r.out}`);
    assert.match(r.out, /not a commit/);
  }
  const r = await run(["trust", "--cwd", dir, "--no-mutate", "--base", "HEAD"], env);
  assert.equal(r.code, 0, r.out);
});

test("modes: --mode only tightens; read-only + --mode nonstop still runs nothing", async () => {
  const { env } = tempHomeEnv();
  const dir = fixture("js-node-test");
  trustRepo(dir, env);
  touch(dir, "src/math.mjs");
  writeMode("ro", ["read-only"], "user", { root: env.AD_ROOT });
  const r = await run(["run", "--cwd", dir, "--session", "ro", "--mode", "nonstop", "--json"], env);
  const j = JSON.parse(r.out);
  assert.equal(j.mode.runs, false, r.out);
  assert.equal(j.results, undefined);
  assert.equal(verifyMode({ cwd: dir, session: "ro", override: "nonstop", env }).label, "read-only");
  // An agent-passed --mode nonstop never grants nonstop: auto stays on the agent budget.
  const auto = verifyMode({ cwd: dir, session: "none-here", override: "nonstop", env });
  assert.equal(auto.budget, null);
  assert.ok(!auto.modes.includes("nonstop"));
  assert.match(auto.note, /--mode nonstop ignored/);
  // The environment can only tighten (audit: env loosening): AD_VERIFY_MODE=nonstop grants nothing, =read-only tightens.
  const viaEnv = verifyMode({ cwd: dir, session: "none-here", override: "nonstop", env: { ...env, AD_VERIFY_MODE: "nonstop" } });
  assert.equal(viaEnv.budget, null, "an environment variable can't grant nonstop");
  assert.ok(!viaEnv.modes.includes("nonstop"));
  assert.equal(verifyMode({ cwd: dir, session: "none-here", env: { ...env, AD_VERIFY_MODE: "read-only" } }).runs, false, "the environment can tighten");
  writeMode("ns2", ["nonstop"], "user", { root: env.AD_ROOT });
  assert.equal(verifyMode({ cwd: dir, session: "ns2", override: "nonstop", env }).budget, "full", "the user's session mode grants nonstop");
  const tight = verifyMode({ cwd: dir, session: "ns2", override: "read-only", env });
  assert.equal(tight.runs, false, "--mode read-only still tightens the user's nonstop");
  assert.equal(verifyMode({ cwd: dir, override: "read-only", env }).runs, false, "an override can tighten auto");
});

test("modes: unknown or misspelled names are refused with exit 2", async () => {
  const { env } = tempHomeEnv();
  const dir = fixture("js-node-test");
  trustRepo(dir, env);
  for (const bad of ["readonly", "Read-Only", "plan only", "nonstop+bogus"]) {
    const r = await run(["run", "--cwd", dir, "--mode", bad], env);
    assert.equal(r.code, 2, `${bad}: ${r.out}`);
    assert.match(r.err, /unknown work mode/);
    assert.equal(r.out, "", `${bad}: nothing ran or printed`);
  }
});

test("modes: a corrupt session mode record fails safe (runs nothing, says so)", async () => {
  const { env } = tempHomeEnv();
  const dir = fixture("js-node-test");
  trustRepo(dir, env);
  touch(dir, "src/math.mjs");
  writeMode("bad", ["nonstop"], "user", { root: env.AD_ROOT });
  const modeDir = path.join(env.AD_ROOT, "state", "work-modes");
  for (const body of ["{not json", JSON.stringify({ modes: ["readonly"] })]) {
    for (const f of fs.readdirSync(modeDir)) fs.writeFileSync(path.join(modeDir, f), body);
    const r = await run(["run", "--cwd", dir, "--session", "bad", "--json"], env);
    assert.equal(JSON.parse(r.out).mode.runs, false, r.out);
    const t = await run(["run", "--cwd", dir, "--session", "bad"], env);
    assert.match(t.out, /mode record unreadable/);
  }
});

test("router: its 41 rows match COVERAGE.md row for row, and every link resolves", () => {
  const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  const router = path.join(ROOT, "skills", "verify", "verify-change", "SKILL.md");
  const text = fs.readFileSync(router, "utf8");
  const cov = fs.readFileSync(path.join(ROOT, "docs", "COVERAGE.md"), "utf8");
  const covRows = [...cov.matchAll(/^\| (\d+) \| ([^|]+?) \| ([^|]+?) \| ([^|]+?) \|/gm)].map((m) => ({ n: m[1], name: m[2], refs: [...m[3].matchAll(/\(\.\.\/skills\/verify\/([^)]+)\)/g)].map((x) => x[1]), who: m[4].trim() }));
  const rRows = [...text.matchAll(/^\| (\d+) \| [^|]+ \| ([^|]+?) \| ([^|]+?) \| ([^|]+?) \|$/gm)].map((m) => ({ n: m[1], name: m[2], refs: [...m[3].matchAll(/\(\.\.\/([^)]+)\)/g)].map((x) => x[1]), who: m[4].trim() }));
  assert.equal(covRows.length, 41);
  assert.deepEqual(rRows, covRows);
  for (const m of text.matchAll(/\]\(([^)#]+)\)/g)) assert.ok(fs.existsSync(path.resolve(path.dirname(router), m[1])), `link ${m[1]}`);
});
