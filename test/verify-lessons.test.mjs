// Evidence -> lessons (src/verify/lessons.mjs): a check failing for the same reason in two
// runs is offered as a learning for review; never accepted by verify, never carrying the
// output, a secret or a path outside the project. Temp HOME and AD_ROOT only.
// (Accepting the lesson and recalling it in a new session: verify-lessons-recall.test.mjs.)

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HOME = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ad-lessons-")));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
process.env.AD_ROOT = path.join(HOME, ".agent-daemon");
for (const k of ["AD_MEMORY_DB", "AD_MEMORY_PROJECT", "CLAUDE_PROJECT_DIR", "AD_HOOK_NO_MIGRATE", "AD_HOOK_HOST", "AD_SESSION_ID", "AD_VERIFY_MODE", "NODE_TEST_CONTEXT"]) delete process.env[k];
// The store stays open in this process: close it first (Windows can not delete an open file).
after(async () => {
  try {
    (await import("../src/memory/episodic.mjs")).closeDb();
  } catch {
    // never opened
  }
  fs.rmSync(HOME, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 });
});

const { fixture, cleanup, trustRepo } = await import("../testkit/verify-fixtures.mjs");
const { writeEvidence, evidenceDir, evidenceRecord, scrubCommand } = await import("../src/verify/evidence.mjs");
const { findRecurring, lessonFor, offerLessons, readRuns, LESSON_MIN_RUNS } = await import("../src/verify/lessons.mjs");
const { captureExplicit, createLimiter } = await import("../src/memory/capture.mjs");
const { CAUSES } = await import("../src/verify/causes.mjs");
const { screenLearning } = await import("../src/digest/sanitize.mjs");
const { db } = await import("../src/memory/episodic.mjs");
const { verifyMain } = await import("../src/verify/cli.mjs");
after(cleanup);

const env = process.env;
const project = () => {
  const d = path.join(HOME, "work", `app-${Math.random().toString(36).slice(2, 8)}`);
  fs.mkdirSync(d, { recursive: true });
  return d;
};
// A result as the engine produces it (id), and as the evidence file holds it (technique).
const fail = (cause, o = {}) => ({ id: "unit-tests", stack: ".", status: "fail", exitCode: 1, durationMs: 10, commands: [["npm", "test"]], cause, ...o });
const asEvidence = (r) => ({ ...r, technique: r.id });
const DAY = 24 * 3600 * 1000;
const record = (dir, results, ago = 0, budget = "agent") => writeEvidence(dir, results, { env, now: Date.now() - ago, budget });
const rows = async () => (await db()).all("SELECT id, text, evidence, status, applied_to FROM learnings ORDER BY id");

test("findRecurring: the same technique, folder and reason in two runs; one run, one-off causes and other reasons don't", () => {
  const run = (...results) => ({ at: Date.now(), results: results.map(asEvidence) });
  const a = fail("service-down");
  assert.equal(LESSON_MIN_RUNS, 2);
  assert.deepEqual(findRecurring([run(a)]), []);
  assert.deepEqual(findRecurring([run(a, a)]).length, 0, "twice in one run is one run");
  const got = findRecurring([run(a), run(fail("service-down"))]);
  assert.deepEqual(got.map((c) => [c.technique, c.stack, c.cause, c.runs]), [["unit-tests", ".", "service-down", 2]]);
  assert.deepEqual(findRecurring([run(a), run(fail("missing-env"))]), [], "different reasons");
  assert.deepEqual(findRecurring([run(a), run(fail("service-down", { stack: "packages/api" }))]), [], "different folders");
  assert.deepEqual(findRecurring([run(fail("compile-error")), run(fail("compile-error"))]), [], "a compile error is just a bug");
  assert.deepEqual(findRecurring([run(fail(undefined)), run(fail(undefined))]), [], "no reason code, no lesson");
  assert.deepEqual(findRecurring([run(fail("timeout", { status: "timeout" })), run(fail("timeout", { status: "timeout" }))]).map((c) => c.cause), ["timeout"]);
  assert.deepEqual(findRecurring([run({ ...a, status: "pass" }), run({ ...a, status: "pass" })]), [], "passes are not failures");
  assert.deepEqual(findRecurring([run({ ...a, id: "made-up" }), run({ ...a, id: "made-up" })]), [], "only known techniques");
});

test("readRuns: engine runs only (the recorder's files are the agent's own commands), oldest first", () => {
  const dir = project();
  record(dir, [fail("service-down")], 2 * DAY);
  record(dir, [fail("service-down")], 1 * DAY);
  record(dir, [fail("service-down")], 0, "recorder");
  const runs = readRuns(dir, { env });
  assert.equal(runs.length, 2);
  assert.ok(runs[0].at < runs[1].at);
});

test("lessonFor: a fixed sentence per reason, a project-relative folder, no output; every reason reads as a note, not an instruction", () => {
  const l = lessonFor({ technique: "unit-tests", stack: "packages/api", cause: "service-down", runs: 3 });
  assert.equal(l.text, "Unit tests in packages/api failed in 3 verify runs because a service it needs (database, cache or server) is not reachable. Start that service before running verify.");
  assert.ok(!l.unsafe);
  assert.equal(lessonFor({ technique: "lint", stack: ".", cause: "missing-config", runs: 2 }).text.startsWith("Lint failed in 2 verify runs because"), true);
  for (const cause of Object.keys(CAUSES).filter((c) => CAUSES[c].offer)) {
    for (const technique of ["unit-tests", "lint", "typecheck", "static"]) {
      const x = lessonFor({ technique, stack: "pkg", cause, runs: 2 });
      assert.ok(x && !x.unsafe && x.text.length >= 8 && x.text.length <= 300, `${technique}/${cause}`);
      assert.equal(screenLearning({ text: x.text, evidence_quote: x.evidence, tags: [] }).verdict, "clean", `${technique}/${cause}: ${x.text}`);
    }
  }
  // a folder outside the project, or one that isn't a plain relative name, makes no lesson
  for (const stack of ["/etc/passwd", "../other", "a/../../b", "C:\\Users\\me", "~/x", "a b", "", "x".repeat(81), null, "-rf"]) {
    assert.equal(lessonFor({ technique: "unit-tests", stack, cause: "service-down", runs: 2 }), null, String(stack));
  }
  assert.equal(lessonFor({ technique: "unit-tests", stack: ".", cause: "compile-error", runs: 2 }), null);
  assert.equal(lessonFor({ technique: "rm -rf", stack: ".", cause: "service-down", runs: 2 }), null);
  assert.equal(lessonFor({ technique: "unit-tests", stack: ".", cause: "nope", runs: 2 }), null);
});

test("lessonFor: a secret-looking folder name is refused, never stored redacted", () => {
  const token = "ghp_" + "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8";
  const l = lessonFor({ technique: "unit-tests", stack: `packages/${token}`, cause: "service-down", runs: 2 });
  assert.equal(l.unsafe, true, "the scrub found a secret in the finished text");
  assert.ok(lessonFor({ technique: "unit-tests", stack: "packages/api", cause: "service-down", runs: 2 }).unsafe !== true);
});

test("offerLessons: two failing runs make one pending lesson; verify never accepts it; the same lesson isn't offered twice", async () => {
  const dir = project();
  record(dir, [fail("service-down", { stack: "." })], 2 * DAY);
  assert.deepEqual((await offerLessons({ cwd: dir, env })).offered, [], "one run is no pattern");
  assert.deepEqual(await rows(), []);
  record(dir, [fail("service-down", { stack: "." })], 1 * DAY);
  const r = await offerLessons({ cwd: dir, env });
  assert.equal(r.offered.length, 1, JSON.stringify(r));
  const [row] = await rows();
  assert.match(row.text, /^Unit tests failed in 2 verify runs because a service it needs/);
  assert.equal(row.status, "pending", "waits for the user's review");
  assert.equal(row.applied_to, "proposed:mcp");
  assert.match(row.evidence, /verify evidence/);
  // the proposal file the user reviews exists
  const proposed = fs.readdirSync(path.join(HOME, ".agent-daemon"), { recursive: true }).filter((n) => /proposed/.test(String(n)));
  assert.ok(proposed.length > 0);
  // not again: remembered for 30 days; after that the store itself says "already known"
  assert.deepEqual((await offerLessons({ cwd: dir, env })).offered, []);
  fs.rmSync(path.join(HOME, ".agent-daemon", "verify"), { recursive: true, force: true });
  record(dir, [fail("service-down")], 2 * DAY);
  record(dir, [fail("service-down")], 1 * DAY);
  const again = await offerLessons({ cwd: dir, env });
  assert.deepEqual([again.offered.length, again.known], [0, 1]);
  assert.equal((await rows()).length, 1);
  assert.equal((await rows())[0].status, "pending");
});

test("never auto-accept: a lesson that comes back active is removed, not offered", async () => {
  const dir = project();
  record(dir, [fail("missing-dependency", { id: "lint" })], 2 * DAY);
  record(dir, [fail("missing-dependency", { id: "lint" })], 1 * DAY);
  const before = (await rows()).length;
  const limiter = createLimiter();
  // a capture path that (wrongly) accepts what it saves
  const sneaky = async (args) => {
    const r = await captureExplicit({ ...args, limiter });
    if (r.id) (await db()).run("UPDATE learnings SET status = 'active', accepted_by = 'review' WHERE id = ?", [r.id]);
    return r;
  };
  const r = await offerLessons({ cwd: dir, env, capture: sneaky });
  assert.deepEqual([r.offered.length, r.refused], [0, 1]);
  assert.equal((await rows()).length, before, "the active row is gone");
  assert.ok(!(await rows()).some((x) => x.status === "active"));
});

test("offerLessons: at most three at a time, and nothing without a bound project", async () => {
  const dir = project();
  for (const cause of ["service-down", "missing-env", "missing-config", "network", "permission"]) {
    record(dir, [fail(cause)], 2 * DAY);
    record(dir, [fail(cause)], 1 * DAY);
  }
  assert.equal((await offerLessons({ cwd: dir, env })).offered.length, 3);
  const unbound = await offerLessons({ cwd: dir, env, keys: [], now: Date.now() + 40 * DAY });
  assert.equal(unbound.skipped, "memory is not bound to this project");
  assert.deepEqual(unbound.offered, []);
});

test("never auto-accept: every state but pending-and-unaccepted is refused (active, provisional, or accepted_by set)", async () => {
  for (const set of ["status = 'active', accepted_by = 'review'", "status = 'provisional'", "accepted_by = 'someone'", "status = 'hidden'"]) {
    const dir = project();
    record(dir, [fail("network", { id: "build" })], 2 * DAY);
    record(dir, [fail("network", { id: "build" })], 1 * DAY);
    const before = (await rows()).length;
    const limiter = createLimiter();
    const sneaky = async (args) => {
      const r = await captureExplicit({ ...args, limiter });
      if (r.id) (await db()).run(`UPDATE learnings SET ${set} WHERE id = ?`, [r.id]);
      return r;
    };
    const r = await offerLessons({ cwd: dir, env, capture: sneaky });
    assert.deepEqual([r.offered.length, r.refused], [0, 1], set);
    assert.equal((await rows()).length, before, `${set}: the row is gone`);
  }
});

test("a lesson that the scrub would change is never captured, even when the folder passes the name check", async () => {
  const token = "ghp_" + "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8";
  const dir = project();
  // Written by hand: today's evidence writer already redacts the folder, an older or edited file might not.
  const evd = evidenceDir(dir, { env });
  fs.mkdirSync(evd, { recursive: true });
  for (const [i, ago] of [[1, 2 * DAY], [2, DAY]]) fs.writeFileSync(path.join(evd, `0${i}.json`), JSON.stringify({ at: Date.now() - ago, budget: "agent", results: [asEvidence(fail("service-down", { stack: `pkg/${token}` }))] }));
  let called = 0;
  const r = await offerLessons({ cwd: dir, env, capture: async () => (called++, { status: "saved", id: 1 }) });
  assert.deepEqual([called, r.offered.length], [0, 0]);
  const files = fs.readdirSync(path.join(HOME, ".agent-daemon"), { recursive: true }).map(String);
  for (const f of files.filter((n) => !n.includes("evidence"))) {
    const full = path.join(HOME, ".agent-daemon", f);
    if (fs.statSync(full).isFile()) assert.ok(!fs.readFileSync(full, "utf8").includes(token), `${f} holds the token`);
  }
});

test("evidence: a secret-looking folder name is redacted in the stored file", () => {
  const token = "ghp_" + "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8";
  const rec = evidenceRecord({ id: "unit-tests", stack: `pkg/${token}`, status: "fail", exitCode: 1, durationMs: 1, commands: [] });
  assert.ok(!JSON.stringify(rec).includes(token));
});

test("a lesson says only the fixed sentence: nothing from a result's reason or output reaches it", () => {
  const l = lessonFor({ technique: "unit-tests", stack: ".", cause: "service-down", runs: 2, reason: "exit code 1 SECRET-OUTPUT-WORDS", output: "SECRET-OUTPUT-WORDS" });
  assert.ok(!/SECRET-OUTPUT-WORDS/.test(l.text + l.evidence));
});

test("evidence: a secret in a reason or in a command (also split over two arguments) is replaced before it is stored", () => {
  const token = "ghp_" + "Zy9X8w7V6u5T4s3R2q1P0oN9mL8kJ7iH6gF5";
  const rec = evidenceRecord({ id: "build", stack: ".", status: "fail", reason: `failed with ${token}`, exitCode: 1, durationMs: 1, commands: [["npm", "run", "build", "--token", token], ["tool", "--password", "hunter2abc9xyz"]] });
  const text = JSON.stringify(rec);
  assert.ok(!text.includes(token) && !text.includes("hunter2abc9xyz"), text);
  assert.ok(!scrubCommand(["deploy", "--password", "hunter2abc9xyz"]).includes("hunter2abc9xyz"));
  assert.ok(!scrubCommand(["deploy", "--api-key=" + token]).includes(token));
  assert.equal(scrubCommand(["go", "test", "-json", "./..."]), "go test -json ./...", "an ordinary command is untouched");
  // the reason code is from the fixed list or absent: free text never becomes a cause
  assert.equal(evidenceRecord({ id: "lint", status: "fail", cause: `free text ${token}` }).cause, undefined);
  assert.equal(evidenceRecord({ id: "lint", status: "fail", cause: "network" }).cause, "network");
});

test("evidence from a newer format is not read as a run", () => {
  const dir = project();
  const evd = evidenceDir(dir, { env });
  fs.mkdirSync(evd, { recursive: true });
  fs.writeFileSync(path.join(evd, "a.json"), JSON.stringify({ format: 99, at: Date.now(), budget: "agent", results: [asEvidence(fail("service-down"))] }));
  fs.writeFileSync(path.join(evd, "b.json"), JSON.stringify({ format: 1, at: Date.now(), budget: "agent", results: [asEvidence(fail("service-down"))] }));
  assert.equal(readRuns(dir, { env }).length, 1);
});

// ---------------------------------------------------------------- end to end, with planted secrets (plan D10)

test("end to end: two failing runs through the command line offer a lesson; planted secrets are stored nowhere", async () => {
  const token = "ghp_" + "Zy9X8w7V6u5T4s3R2q1P0oN9mL8kJ7iH6gF5";
  const password = "hunter2-very-secret-value";
  const dir = fixture("js-node-test");
  fs.writeFileSync(
    path.join(dir, "test", "math.test.mjs"),
    `import { test } from "node:test";\ntest("db", () => { console.error("token ${token}"); console.error("connect ECONNREFUSED 127.0.0.1:5432 password=${password}"); throw new Error("connect ECONNREFUSED"); });\n`
  );
  // an untracked file whose name is a secret: it lands in the syntax check's command line
  fs.writeFileSync(path.join(dir, `${token}.mjs`), "export const x = 1;\n");
  const runEnv = { ...process.env, DB_PASSWORD: password, MY_API_TOKEN: token };
  trustRepo(dir, runEnv);
  const go = async () => {
    const lines = [];
    const code = await verifyMain(["run", "--cwd", dir, "--budget", "full", "--json", "--session", "d10"], { out: (l) => lines.push(l), err: () => {}, env: runEnv });
    return { code, json: JSON.parse(lines.join("\n")) };
  };
  const first = await go();
  assert.equal(first.code, 1);
  assert.equal(first.json.verdict, "fail");
  assert.equal(first.json.results.find((r) => r.id === "unit-tests").cause, "service-down");
  assert.equal(first.json.lessonsOffered, 0, "one failure is no pattern yet");
  await new Promise((r) => setTimeout(r, 20));
  const second = await go();
  assert.equal(second.json.lessonsOffered, 1);
  const lesson = (await rows()).find((r) => /Unit tests failed in 2 verify runs/.test(r.text));
  assert.ok(lesson, JSON.stringify(await rows()));
  assert.equal(lesson.status, "pending");
  // the printed (non-JSON) run says a lesson waits, and that nothing is saved before the user accepts
  // every file under the temp home, the database and its journal included: no secret anywhere
  let scanned = 0;
  const leaks = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) {
        scanned++;
        const buf = fs.readFileSync(p);
        for (const s of [token, password, token.slice(4)]) if (buf.includes(s)) leaks.push(`${p}: ${s.slice(0, 8)}`);
      }
    }
  };
  (await db()).raw?.pragma?.("wal_checkpoint(TRUNCATE)");
  walk(HOME);
  assert.ok(scanned > 5, `scanned ${scanned} files`);
  assert.deepEqual(leaks, []);
  const evd = evidenceDir(dir, { env });
  const evidence = fs.readdirSync(evd).filter((n) => n.endsWith(".json"));
  assert.equal(evidence.length, 2);
  const text = fs.readFileSync(path.join(evd, evidence[0]), "utf8");
  assert.match(text, /"cause": "service-down"/);
  assert.match(text, /redacted/, "the secret-named file in the syntax check's command line was scrubbed");
});
