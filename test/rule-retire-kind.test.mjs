// rule-retire: a rule line an accepted rule-suggest added can be taken out again. A line written by hand cannot. No
// review token here: the loop's record is written as apply writes it, and the kind's own slots are called.
import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeWorld, submitVia, user } from "../testkit/wrapup-fixtures.mjs";
import { KINDS, slotOf, countClass, batchable } from "../src/wrapup/kinds.mjs";
import { SCHEMA_TEXT, validateProposal } from "../src/wrapup/schema.mjs";
import { undoRoot } from "../src/wrapup/apply.mjs";
import { previewAppend } from "../src/wrapup/targets.mjs";
import { detail } from "../src/wrapup/review.mjs";
import { planRule, ruleLine, RULES_HEADING } from "../src/wrapup/instr.mjs";
import { addProposal, updateProposal, undoFile } from "../src/wrapup/store.mjs";
import { signJson } from "../src/wrapup/sign.mjs";
import { sha256, writeJson } from "../src/wrapup/util.mjs";

const world = makeWorld({ prefix: "ad-rule-retire-" });
after(() => world.cleanup());
const P = world.project;
const CLAUDE = path.join(P, "CLAUDE.md");
const RULE = "Run the parser tests before pushing";
const HAND = "- Written by hand and kept";
const SAID = "we have a check for that now, drop the rule about parser tests";
const entries = [user(SAID)];
const read = () => fs.readFileSync(CLAUDE, "utf8");

beforeEach(async () => {
  await world.reset();
  fs.writeFileSync(CLAUDE, `# App\n\n${HAND}\n`);
  fs.rmSync(path.join(P, "AGENTS.md"), { force: true });
});

/** The state after the user accepted a rule-suggest: the line in the file, its signed undo record, the applied proposal. */
function loopWrote(text = RULE) {
  const before = read();
  const [it] = planRule(P, { target: "CLAUDE.md", text }).items;
  fs.writeFileSync(CLAUDE, it.next);
  const rec = addProposal(P, { kind: "rule-suggest", title: "a rule", target: "CLAUDE.md", text });
  updateProposal(P, rec.id, { status: "applied" });
  const ops = [{ type: "modify", path: it.abs, before, after: sha256(it.next), display: "CLAUDE.md", rule: ruleLine(text) }];
  writeJson(undoFile(P, rec.id), { id: rec.id, kind: "rule-suggest", ops, sig: signJson({ id: rec.id, kind: "rule-suggest", ops }) });
  return rec.id;
}

const retire = (over = {}) => ({ kind: "rule-retire", title: "Retire the parser test rule", why: "a check does it now", target: "CLAUDE.md", text: RULE, reason: "replaced-by-check", evidence: [SAID], ...over });
const submit = async (p) => {
  const r = await submitVia(world, [p], { entries });
  return { line: r.line, rec: r.records[0] };
};

test("the core row: tier C, counts as other, never batched, steers", () => {
  const row = KINDS["rule-retire"];
  assert.deepEqual([row.tier, row.family, row.label, row.steers, row.pack], ["C", "rule", "rule retire", true, undefined]);
  assert.equal(countClass("rule-retire"), "other");
  assert.equal(batchable("rule-retire"), false);
  assert.ok(SCHEMA_TEXT.includes(row.schemaText));
});

test("the payload: the line, the file, and a reason from the closed list", () => {
  const ok = validateProposal(retire({ target: undefined, text: `- ${RULE}` }));
  assert.equal(ok.ok, true, ok.why);
  assert.deepEqual([ok.p.target, ok.p.reason], ["both", "replaced-by-check"]);
  for (const [over, re] of [[{ reason: "bored" }, /reason/], [{ reason: undefined }, /reason/], [{ target: "README.md" }, /CLAUDE\.md/], [{ text: "two\nlines of rule" }, /one line/], [{ text: "" }, /text/]]) {
    const r = validateProposal(retire(over));
    assert.equal(r.ok, false, JSON.stringify(over));
    assert.match(r.why, re);
  }
});

test("a line the loop added is taken; its preview shows the one line going", async () => {
  loopWrote();
  const { line, rec } = await submit(retire());
  assert.equal(rec?.kind, "rule-retire", line);
  assert.deepEqual([rec.flagged, rec.diff, rec.base_sha256], [false, undefined, null]);
  assert.match(detail(rec), /CLAUDE\.md.*replaced-by-check.*Run the parser tests/);
  const preview = previewAppend(P, rec);
  assert.equal(preview.ok, true, preview.why);
  assert.match(preview.text, new RegExp(`^-- ${RULE}$`, "m"));
});

test("a hand-written line, an absent one, a repeated one, or one inside a managed block is refused", async () => {
  loopWrote();
  const hand = await submit(retire({ text: HAND }));
  assert.equal(hand.rec, undefined);
  assert.match(hand.line, /not a line the loop added/);
  fs.appendFileSync(CLAUDE, `\n${ruleLine(RULE)}\n`);
  const twice = await submit(retire());
  assert.match(twice.line, /exactly once/);
  fs.writeFileSync(CLAUDE, `# App\n\n<!-- agent-daemon:start -->\n${ruleLine(RULE)}\n<!-- agent-daemon:end -->\n`);
  assert.match((await submit(retire())).line, /exactly once/);
  fs.writeFileSync(CLAUDE, "# App\n");
  assert.match((await submit(retire())).line, /exactly once/);
});

test("a tampered record is no proof the loop wrote a line", async () => {
  const id = loopWrote();
  const rec = JSON.parse(fs.readFileSync(undoFile(P, id), "utf8"));
  rec.ops[0].rule = HAND;
  writeJson(undoFile(P, id), rec);
  assert.match((await submit(retire({ text: HAND }))).line, /not a line the loop added/);
});

test("apply removes the line and our empty heading; the undo op puts it back", async () => {
  loopWrote();
  const withRule = read();
  const { rec } = await submit(retire());
  const r = slotOf("rule-retire", "apply")({ cwd: P, id: rec.id, p: rec, env: process.env, now: Date.now() });
  assert.equal(r.ok, true, r.why);
  assert.doesNotMatch(read(), new RegExp(RULE));
  assert.ok(!read().includes(RULES_HEADING) && read().includes(HAND));
  const [op] = r.ops;
  assert.deepEqual([op.type, op.before, op.after, op.retired], ["modify", withRule, sha256(read()), ruleLine(RULE)]);
  assert.ok(undoRoot(P, op.path, process.env, "rule-retire"), "an undo may restore CLAUDE.md");
  const undo = slotOf("rule-retire", "undo");
  assert.equal(undo.strictSig, true);
  const moved = `${read()}\n## Later\n\n- another line\n`;
  const back = undo.ourLine(moved, op);
  assert.ok(back.includes(ruleLine(RULE)) && back.includes("- another line"));
  assert.equal(undo.ourLine(back, op), null, "already there: nothing to put back");
});

function skill(name, body) {
  const dir = path.join(P, ".claude", "skills", name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: Use when ${name} is asked for.\n---\n# ${name}\n\n${body}\n`);
}

test("a rule an installed skill leans on is flagged, naming the skill", async (t) => {
  t.after(() => fs.rmSync(path.join(P, ".claude", "skills"), { recursive: true, force: true }));
  const POINTER = "Follow docs/rules/release-gate.md.";
  const fresh = async () => {
    await world.reset();
    fs.writeFileSync(CLAUDE, `# App\n\n${HAND}\n`);
  };
  loopWrote();
  loopWrote(POINTER);
  skill("unrelated", "Run the tests and release the gate by hand.");
  const free = (await submit(retire())).rec;
  assert.deepEqual([free.flagged, free.flags], [false, []]);

  // The line said again, across a line break and in other case.
  skill("says-it", "Before anything: run the parser\ntests before PUSHING.");
  await fresh();
  loopWrote();
  const quoted = (await submit(retire())).rec;
  assert.equal(quoted.flagged, true);
  assert.deepEqual(quoted.flags, ["a skill depends on this rule: says-it"]);

  // The line points at a rule file: a skill that names the file or its id leans on it too.
  skill("by-path", "Read docs/rules/release-gate.md first.");
  skill("by-id", "The `release-gate` rule applies.");
  skill("near-miss", "The pre-release-gate-check step.");
  // The id's words used as ordinary words name no rule.
  skill("plain-words", "Keep the release-gate closed while testing.");
  await fresh();
  loopWrote(POINTER);
  const pointed = (await submit(retire({ text: POINTER }))).rec;
  assert.deepEqual(pointed.flags, ["a skill depends on this rule: by-id, by-path"]);
});
