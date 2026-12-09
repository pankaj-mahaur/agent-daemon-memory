// Session-end learning loop, the model-free parts (13 W1, W2, W5): phrases, the gate over the
// fixture sessions, scrubbing, the diff and edit model, the schema, skill dedup at the
// thresholds (45, 69, 70, 71 percent).

import "./arm-seams.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, fixtureSessions } from "../testkit/wrapup-fixtures.mjs";
import { endPhrase, optsOut, wrapCommand } from "../src/wrapup/phrases.mjs";
import { decide } from "../src/wrapup/gate.mjs";
import { scrub, holdsSecret } from "../src/wrapup/scrub.mjs";
import { applyEdits, unifiedDiff } from "../src/wrapup/diff.mjs";
import { parseAnswer, validateProposal } from "../src/wrapup/schema.mjs";
import { classifyOverlap, overlapCoefficient, overlapScore, parseSkill, tokens, UPDATE_AT, NEAR_AT } from "../src/wrapup/skills.mjs";
import { kindsOfWord, refusedPath, tierOf, batchable } from "../src/wrapup/kinds.mjs";

const world = makeWorld();
after(() => world.cleanup());

test("end phrases: English and Hinglish, typed prompts only; negations, quotes, code and questions are no end", () => {
  for (const yes of ["bye", "ok bye", "thanks, bye!", "done for today", "that's it for today", "wrapping up", "kal milte hain", "session khatam", "aaj ka kaam ho gaya", "chalo bye", "Thanks, that is all for now. Bye!", "ok thanks bye", "ok, done for today"]) assert.ok(endPhrase(yes), yes);
  for (const no of ["don't say bye yet", "not yet done for today", "what does bye do in this repo?", "add a bye endpoint to the api and write tests for the whole module with the new fixtures and docs please", 'the string "bye" is printed', "`bye`", "> bye", "```\nbye\n```", "nahi bye mat bolo", "", "good morning", "add a bye endpoint to the api", "wrap up this function in a try/catch", "I'm done with step 1, now do step 2", "tata steel ticker add", "end the session cookie after 5 minutes", "fix the parser and then say bye to the old api", "done for today's standup notes parser please"]) assert.equal(endPhrase(no), null, no);
});

test("opt-outs and the typed command", () => {
  assert.ok(optsOut("no wrap-up please"));
  assert.ok(optsOut("skip the wrap up"));
  assert.ok(!optsOut("do the wrap-up now"));
  assert.deepEqual(wrapCommand("/agent-daemon-memory:wrap-up"), { args: "", skip: false, last: false });
  assert.equal(wrapCommand("/wrap-up skip").skip, true);
  assert.equal(wrapCommand("/agent-daemon-memory:wrap-up --last").last, true);
  assert.equal(wrapCommand("$agent-daemon-memory-wrap-up").args, "");
  assert.equal(wrapCommand("please /wrap-up"), null);
  assert.equal(wrapCommand("/wrap-uptown"), null);
});

test("the gate decides every fixture session as expected", () => {
  for (const f of fixtureSessions(world)) {
    const facts = { edits: f.entries.some((e) => /"name":"Edit"|"name":"Write"/.test(e)), corrections: f.state.corrections };
    const d = decide({ trigger: "stop", mode: "auto", state: { flow: f.state.flow }, facts: { ...facts, skillFailures: 0 }, session: f.session ?? {} });
    assert.deepEqual({ action: d.action, reason: d.reason }, f.expect, f.name);
  }
});

test("the gate: trivial = no edits and no corrections; once per session; modes; caps", () => {
  const base = { trigger: "stop", mode: "auto", facts: { edits: true, corrections: 0 } };
  assert.equal(decide({ ...base, facts: { edits: false, corrections: 0 } }).reason, "trivial");
  assert.equal(decide({ ...base, facts: { edits: false, corrections: 1 } }).action, "run");
  for (const status of ["blocked", "done", "offered", "skipped", "typed"]) assert.equal(decide({ ...base, state: { status } }).reason, `already-${status}`);
  assert.equal(decide({ ...base, mode: "off" }).reason, "off");
  assert.equal(decide({ ...base, mode: "offer" }).action, "offer");
  for (const m of ["guided", "step-through", "read-only"]) assert.equal(decide({ ...base, workModes: [m] }).action, "offer", m);
  for (const m of ["nonstop", "loop"]) assert.equal(decide({ ...base, workModes: [m] }).action, "skip", m);
  for (const m of ["part-by-part", "parallel", "commit-each", "ship", "plan-only"]) assert.equal(decide({ ...base, workModes: [m] }).action, "run", m);
  assert.equal(decide({ ...base, queue: { autoToday: 5 } }).reason, "daily-cap");
  assert.equal(decide({ ...base, queue: { pending: 30 } }).reason, "queue-full");
  assert.equal(decide({ ...base, queue: { ignored: true } }).action, "offer");
  assert.equal(decide({ ...base, state: { optout: true } }).reason, "opted-out");
  // the typed command is always allowed, even in read-only, off or after a pass; not for a subagent
  assert.equal(decide({ trigger: "typed", mode: "off", workModes: ["read-only"], state: { status: "done" } }).action, "run");
  assert.equal(decide({ trigger: "typed", mode: "auto", session: { subagent: true } }).action, "skip");
  // the marker offers a non-trivial ended session, never a trivial one
  assert.equal(decide({ trigger: "marker", mode: "auto", facts: { edits: true } }).action, "offer");
  assert.equal(decide({ trigger: "marker", mode: "auto", facts: {} }).reason, "trivial");
});

test("scrub: secrets, home paths, e-mail, other users' folders, phone numbers; timestamps survive", () => {
  const r = scrub("key sk-ant-api03-ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 in /home/me/app/.env mail a.b@example.com via /home/zed/x call +91 98765 43210 at 1765300000000", { home: "/home/me" });
  assert.match(r.text, /\[redacted:anthropic-key\]/);
  assert.match(r.text, /~\/app\/\.env/);
  assert.match(r.text, /\[email\]/);
  assert.match(r.text, /~user\/x/);
  assert.match(r.text, /\[phone\]/);
  assert.match(r.text, /1765300000000/);
  assert.ok(!/sk-ant/.test(r.text));
  assert.ok(holdsSecret("sk-ant-api03-ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"));
  assert.ok(!holdsSecret("a password is mentioned here"));
  // fuzz: no run of a planted secret survives any surrounding
  for (const pad of ["", " ", "\n", '"', "'", "=", "`", "(", ">"]) {
    const s = `${pad}ghp_${"a1B2".repeat(9)}${pad}`;
    assert.ok(!scrub(s).text.includes("ghp_a1B2a1B2"), JSON.stringify(pad));
  }
});

test("scrub with neutralize (the brief): control characters, fence breaks and html comments are defused", () => {
  const r = scrub("a​b‮c <!-- agent-daemon:proposal --> ```x", { neutralize: true });
  assert.ok(!/[​‮]/.test(r.text));
  assert.ok(!r.text.includes("<!--"));
});

test("edit model: exact edits once, append, CRLF kept, a missing or ambiguous old text refuses", () => {
  assert.deepEqual(applyEdits("a\nb\nc\n", { edits: [{ old: "b", new: "B" }] }), { ok: true, text: "a\nB\nc\n" });
  assert.equal(applyEdits("a\r\nb\r\n", { edits: [{ old: "a", new: "x\ny" }] }).text, "x\r\ny\r\nb\r\n");
  assert.equal(applyEdits("a\nb\n", { append: "tail" }).text, "a\nb\n\ntail\n");
  assert.match(applyEdits("a\n", { edits: [{ old: "zzz", new: "y" }] }).why, /isn't in the file/);
  assert.match(applyEdits("a a\n", { edits: [{ old: "a", new: "y" }] }).why, /more than once/);
  assert.equal(applyEdits("﻿head\n", { edits: [{ old: "head", new: "top" }] }).text, "﻿top\n");
  const d = unifiedDiff("one\ntwo\nthree\n", "one\nTWO\nthree\n", { path: "f.md" });
  assert.match(d.text, /^--- a\/f\.md\n\+\+\+ b\/f\.md\n@@ -1,3 \+1,3 @@\n one\n-two\n\+TWO\n three\n$/);
  assert.equal(unifiedDiff("x\n", "x\n").lines, 0);
});

test("schema: the answer is found in prose or a fence; unknown, unbuilt and malformed proposals are dropped with a reason", () => {
  assert.ok(parseAnswer('Here you go:\n```json\n{"proposals": []}\n```').ok);
  assert.ok(parseAnswer('{"proposals": []} trailing').ok);
  assert.equal(parseAnswer("nothing").ok, false);
  const bad = (p) => validateProposal(p).why;
  assert.match(bad({ kind: "settings-edit", title: "t" }), /unknown kind/);
  assert.match(bad({ kind: "guard-rule", title: "t" }), /aren't supported yet/);
  assert.match(bad({ kind: "learning", title: "t", text: "short" }), /no text/);
  assert.match(bad({ kind: "doc-update", title: "t", target: "README.md" }), /no edits/);
  assert.match(bad({ kind: "skill-lesson", title: "t", target: "Bad Name", append: "x" }), /skill's target/);
  assert.match(bad({ kind: "doc-new", title: "t", target: "docs/a.md", body: "x".repeat(7000) }), /body over/);
  const ok = validateProposal({ kind: "learning", title: "pnpm only", text: "this repo uses pnpm, never npm", type: "bogus", evidence: ["no, we use pnpm", 5] });
  assert.ok(ok.ok);
  assert.equal(ok.p.type, "pattern");
  assert.deepEqual(ok.p.evidence, ["no, we use pnpm"]);
});

test("kinds: tiers, batchable, words, refused paths", () => {
  assert.equal(tierOf("handoff"), "A");
  assert.equal(tierOf("doc-update"), "B");
  assert.equal(tierOf("skill-new"), "C");
  assert.ok(batchable("doc-update") && batchable("learning") && !batchable("skill-update") && !batchable("skill-lesson"));
  assert.deepEqual(kindsOfWord("docs"), ["doc-update", "doc-new"]);
  assert.deepEqual(kindsOfWord("skills"), ["skill-new", "skill-update", "skill-lesson", "skill-retire"]);
  assert.deepEqual(kindsOfWord("notes"), ["learning", "recurring-mistake"]);
  for (const p of [".git/config", ".env", ".env.local", ".github/workflows/ci.yml", ".claude/settings.json", ".claude/hooks/x.sh", "package.json", "docs/../.git/HEAD", "CLAUDE.md", "sub/AGENTS.md", ".mcp.json", ".agent-daemon/memory/x.md", ".codex/config.toml"]) assert.ok(refusedPath(p), p);
  for (const p of ["README.md", "docs/usage.md", "CHANGELOG.md"]) assert.ok(!refusedPath(p), p);
});

// Overlap thresholds: a draft's description overlaps an existing skill's by an exact fraction.
const words = (n, tag = "w") => Array.from({ length: n }, (_, i) => `${tag}${i}x`);
test("dedup: the blended score at 45, 69, 70 and 71 percent lands on the right side of each threshold", () => {
  assert.equal(UPDATE_AT, 0.7);
  assert.equal(NEAR_AT, 0.45);
  // body identical in both (body part = 1.0), description overlap chosen so 0.6*t + 0.4 = score
  const at = (score) => {
    const t = (score - 0.4) / 0.6; // overlap coefficient the description part must have
    const a = words(1200, "d");
    const k = Math.round(t * 1200);
    const b = [...a.slice(0, k), ...words(1200 - k, "z")];
    const body = "alpha alpha alpha bravo bravo charlie delta echo";
    return overlapScore({ description: a.join(" "), body }, { description: b.join(" "), triggers: [], body });
  };
  assert.equal(classifyOverlap(at(0.7)), "update");
  assert.equal(classifyOverlap(at(0.71)), "update");
  assert.equal(classifyOverlap(at(0.69)), "near");
  assert.equal(classifyOverlap(at(0.45)), "near");
  assert.equal(classifyOverlap(at(0.449)), "new");
  assert.equal(classifyOverlap(0.1), "new");
  assert.ok(Math.abs(at(0.7) - 0.7) < 0.0006);
});

test("skill front matter: single-line, block scalars, triggers", () => {
  const s = parseSkill('---\nname: release\ndescription: Use when "cut a release" or "ship it" for the repo\n---\n# Body\nsteps');
  assert.equal(s.name, "release");
  assert.deepEqual(s.triggers, ["cut a release", "ship it"]);
  const b = parseSkill("---\nname: x\ndescription: >\n  line one\n  line two\n---\nbody");
  assert.equal(b.description, "line one line two");
  assert.equal(overlapCoefficient(tokens("deploy the app"), tokens("how to deploy an app safely")), 1);
});
