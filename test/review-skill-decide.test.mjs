// V7: the host decides a skill proposal inline (onSkillProposal's answer), still behind the
// review token; projects.migrate is a token-gated write.

import "./arm-seams.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), "ad-skill-decide-"));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
process.env.AD_ROOT = path.join(HOME, ".agent-daemon");
for (const k of ["AD_MEMORY_DB", "AD_MEMORY_PROJECT", "CLAUDE_PROJECT_DIR", "AD_TOOL_SHELL", "AD_HOOK_HOST"]) delete process.env[k];

const ep = await import("../src/memory/episodic.mjs");
const { runInteractiveReview, SKILL_NOTE } = await import("../src/review.mjs");
const { renderSkillProposal, skillSha } = await import("../src/digest/skill-lesson.mjs");
const { markOwnFolder } = await import("../src/memory/projects.mjs");
const { TERMINAL } = await import("../testkit/memory-trust.mjs");
const { createMemory } = await import("../src/api/index.mjs");
const { testSeams } = await import("../src/memory/gate-env.mjs");
const { isReviewToken } = await import("../src/memory/review-service.mjs");

const handle = await ep.db();
after(() => {
  ep.closeDb();
  fs.rmSync(HOME, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const SKILL = "---\nname: demo-skill\ndescription: Use when testing.\n---\n\n# demo-skill\n\nSteps.\n";
const PROPOSAL = renderSkillProposal({ skill: "demo-skill", base: skillSha("x"), body: SKILL, origin: "gepa" });

let n = 0;
async function review(answer, { dialog, typed = null, before = null } = {}) {
  const dir = path.join(HOME, "work", `p${++n}`);
  fs.mkdirSync(path.join(dir, ".git"), { recursive: true });
  fs.mkdirSync(path.join(dir, ".agent-daemon", "proposed"), { recursive: true });
  markOwnFolder(dir);
  const file = path.join(dir, ".agent-daemon", "proposed", "skill-demo.md");
  fs.writeFileSync(file, PROPOSAL);
  before?.(dir);
  const out = [];
  const applied = [];
  const ask = typeof answer === "function" ? answer : () => answer;
  const onSkillProposal = async (p) => {
    const r = await ask(p);
    return r && typeof r === "object" && r.decision !== "skip" ? { ...r, apply: r.apply ?? (async (x) => applied.push(x)) } : r;
  };
  const code = await runInteractiveReview({
    cwd: dir, handle, keys: [ep.projectSlug(dir)], env: {}, isTTY: () => true,
    ancestry: dialog ? () => ({ verdict: "unknown" }) : TERMINAL, ...(dialog ? { dialog } : {}),
    out: (l) => out.push(String(l)), proposals: true, onSkillProposal,
    // The package's own per-proposal question: "Type accept to confirm" (typed: what the user types).
    io: { ask: async (q) => { const m = /Type (\w+) to confirm/.exec(q); return m ? (typed ?? m[1]) : "s"; } },
  });
  const appliedDir = path.join(dir, ".agent-daemon", "applied");
  return { code, file, text: out.join("\n"), applied, appliedFiles: fs.existsSync(appliedDir) && fs.statSync(appliedDir).isDirectory() ? fs.readdirSync(appliedDir) : [] };
}

test("accept from the host: apply gets the review token, the file moves to applied/", async () => {
  const r = await review({ decision: "accept", note: "looks right" });
  assert.equal(r.applied.length, 1);
  assert.equal(r.applied[0].decision, "accept");
  assert.ok(isReviewToken(r.applied[0].token), "a real review token");
  assert.ok(!fs.existsSync(r.file));
  assert.deepEqual(r.appliedFiles, ["skill-demo.md"]);
  assert.match(r.text, /✓ accepted \(looks right\)/);
  assert.match(r.text, /accepted=1/);
  assert.doesNotMatch(r.text, /Left queued/);
});

test("reject from the host: the file is deleted", async () => {
  const r = await review({ decision: "reject", note: "wrong skill" });
  assert.equal(r.applied[0].decision, "reject");
  assert.ok(!fs.existsSync(r.file));
  assert.match(r.text, /✗ rejected \(wrong skill\)/);
  assert.match(r.text, /rejected=1/);
});

test("skip, an unknown answer, a throw: left queued, as before", async () => {
  for (const answer of [{ decision: "skip", note: "later" }, { decision: "nope" }, undefined, () => { throw new Error("boom"); }]) {
    const r = await review(answer);
    assert.equal(fs.readFileSync(r.file, "utf8"), PROPOSAL);
    assert.deepEqual(r.appliedFiles, []);
    assert.ok(r.text.includes(SKILL_NOTE));
    assert.match(r.text, /skipped=1/);
  }
});

test("no review token (the dialog code not given): accept and reject leave it queued, apply never runs", async () => {
  for (const decision of ["accept", "reject"]) {
    const r = await review({ decision }, { dialog: async () => ({ ok: false, text: "accepting needs the dialog code." }) });
    assert.equal(r.applied.length, 0);
    assert.equal(fs.readFileSync(r.file, "utf8"), PROPOSAL);
    assert.match(r.text, /dialog code/);
    assert.match(r.text, /skipped=1/);
  }
});

test("a failing apply leaves the proposal queued", async () => {
  const r = await review({ decision: "accept", apply: async () => { throw new Error("disk full"); } });
  assert.equal(fs.readFileSync(r.file, "utf8"), PROPOSAL);
  assert.match(r.text, /failed \(disk full\): left queued/);
});

test("projects.migrate: refused without a terminal and without a token; with one it backfills", async () => {
  const root = path.join(HOME, "mig", ".agent-daemon");
  const mem = createMemory({ appId: "ad", root, home: path.join(HOME, "mig"), env: { ...process.env, AD_ROOT: root } });
  try {
    for (const k of Object.keys(testSeams)) delete testSeams[k];
    Object.assign(testSeams, { isTTY: () => false });
    await assert.rejects(mem.projects.migrate({}), (e) => e.code === "REVIEW_REFUSED");
    Object.assign(testSeams, { isTTY: () => true, ancestry: TERMINAL });
    await assert.rejects(mem.projects.migrate({ fake: true }), (e) => e.code === "REVIEW_REFUSED");
    const { token } = await mem.review.token();
    const r = await mem.projects.migrate(token);
    assert.equal(typeof r, "object");
  } finally {
    for (const k of Object.keys(testSeams)) delete testSeams[k];
    mem.store.close();
  }
});

test("proposals.resolve records the user's decision with a review token; only a queued row changes", async () => {
  const root = path.join(HOME, "resolve", ".agent-daemon");
  const mem = createMemory({ appId: "ad", root, home: path.join(HOME, "resolve"), env: { ...process.env, AD_ROOT: root } });
  try {
    for (const k of Object.keys(testSeams)) delete testSeams[k];
    Object.assign(testSeams, { isTTY: () => false });
    const id = await mem.proposals.record({ kind: "skill-update", title: "demo" });
    await assert.rejects(mem.proposals.resolve({}, id, { status: "accepted" }), (e) => e.code === "REVIEW_REFUSED");
    Object.assign(testSeams, { isTTY: () => true, ancestry: TERMINAL });
    const { token } = await mem.review.token();
    await assert.rejects(mem.proposals.resolve(token, id, { status: "queued" }), /accepted" or "rejected/);
    assert.equal(await mem.proposals.resolve(token, id, { status: "rejected", note: "not now" }), true);
    const [row] = await mem.proposals.list({});
    assert.equal(row.status, "rejected");
    assert.equal(row.resolutionNote, "not now");
    assert.ok(row.resolvedAt);
    assert.equal(await mem.proposals.resolve(token, id, { status: "accepted" }), false, "a resolved row stays as decided");
  } finally {
    for (const k of Object.keys(testSeams)) delete testSeams[k];
    mem.store.close();
  }
});

test("the package asks the user about each proposal: not typed, nothing applied and it stays queued", async () => {
  for (const decision of ["accept", "reject"]) {
    const r = await review({ decision }, { typed: "no" });
    assert.equal(r.applied.length, 0);
    assert.equal(fs.readFileSync(r.file, "utf8"), PROPOSAL);
    assert.match(r.text, /not confirmed — left queued/);
  }
});

test("a file that can't leave the queue: apply never runs (never applied and still queued)", async () => {
  // applied/ is a file, so the move fails.
  const r = await review({ decision: "accept" }, { before: (dir) => fs.writeFileSync(path.join(dir, ".agent-daemon", "applied"), "x") });
  assert.equal(r.applied.length, 0);
  assert.equal(fs.readFileSync(r.file, "utf8"), PROPOSAL);
  assert.match(r.text, /couldn't be moved .*nothing applied/);
  assert.match(r.text, /skipped=1/);
});

test("a failing apply on reject puts the file back", async () => {
  const r = await review({ decision: "reject", apply: async () => { throw new Error("nope"); } });
  assert.equal(fs.readFileSync(r.file, "utf8"), PROPOSAL);
  assert.match(r.text, /failed \(nope\): left queued/);
});
