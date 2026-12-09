// packs-2 E1: wrapup/skills.mjs `overlapScore` now delegates to the shared scorer (packs/trigger-score.mjs). Every number it gives is the
// number the pre-move implementation (embedded here, verbatim) gave, on a spread of drafts, so no existing wrap-up output changes.

import { test } from "node:test";
import assert from "node:assert/strict";
import { overlapScore, closestSkill, classifyOverlap, tokens, topKeywords, overlapCoefficient } from "../src/wrapup/skills.mjs";
import * as shared from "../src/packs/trigger-score.mjs";

// ---- the implementation as it was before the move (wrapup/skills.mjs on main at b2a44e23) ----
const STOP = new Set("the and for with that this from when you your are was were have has had not but all any can use used using into than then them they their what which will would should could also only just very more most some such each other these those about after before over under between while where there here how why who whom whose its it's".split(" "));
const oldTokens = (text) => String(text ?? "").toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, " ").split(/[\s-]+/).filter((w) => w.length >= 3 && !STOP.has(w));
const oldTop = (text, n = 5) => {
  const freq = new Map();
  for (const w of oldTokens(text)) freq.set(w, (freq.get(w) ?? 0) + 1);
  return [...freq.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, n).map(([w]) => w);
};
const oldCoeff = (a, b) => {
  const A = new Set(a);
  const B = new Set(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / Math.min(A.size, B.size);
};
const oldScore = (draft, existing) => {
  const trigger = oldCoeff(oldTokens(draft.description), oldTokens(`${existing.description} ${existing.triggers?.join(" ") ?? ""}`));
  const keys = oldTop(draft.body, 5);
  const bodyWords = new Set(oldTokens(existing.body));
  const body = keys.length ? keys.filter((k) => bodyWords.has(k)).length / keys.length : 0;
  return 0.6 * trigger + 0.4 * body;
};

const TEXTS = [
  "Use when investigating a bug, unexpected behavior, empty data, blank screen or a weird console error",
  "Database schema and migration discipline. Use when adding migration files, changing columns or tables",
  "Run the release: bump the version, update the changelog, tag and publish to npm",
  "",
  "  ",
  "Über-fancy naïve café résumé handling of unicode words, 日本語 words and numbers 12345",
  "a b c d e",
  "the and for with that this from",
  "retry the flaky test three times before filing a bug; log the seed",
  "Pankaj's setup: omarchy hyprland keybindings window rules monitors gaps borders",
];
const skillOf = (d, b, triggers) => ({ description: d, body: b, triggers });

test("overlapScore equals the pre-move implementation on every pair of a spread of texts", () => {
  let pairs = 0;
  for (const a of TEXTS) {
    for (const b of TEXTS) {
      for (const [bodyA, bodyB] of [[a, b], [b, a], ["", b], [a, ""]]) {
        const draft = { description: a, body: bodyA };
        const existing = skillOf(b, bodyB, pairs % 3 === 0 ? ["use when adding", "migration files"] : undefined);
        assert.equal(overlapScore(draft, existing), oldScore(draft, existing), `${a.slice(0, 20)} / ${b.slice(0, 20)}`);
        assert.equal(shared.overlapScore(draft, existing), oldScore(draft, existing));
        pairs++;
      }
    }
  }
  assert.ok(pairs >= 400);
});

test("the word rules are unchanged: tokens, topKeywords, overlapCoefficient", () => {
  for (const t of TEXTS) {
    assert.deepEqual(tokens(t), oldTokens(t));
    assert.deepEqual(topKeywords(t), oldTop(t));
    assert.deepEqual(topKeywords(t, 2), oldTop(t, 2));
    assert.equal(overlapCoefficient(tokens(t), tokens(TEXTS[0])), oldCoeff(oldTokens(t), oldTokens(TEXTS[0])));
  }
  assert.equal(tokens, shared.tokens);
});

test("closestSkill and classifyOverlap give the same verdicts (the 0.70 update rule and the 0.45 near rule stand)", () => {
  const inv = TEXTS.filter((t) => t.trim()).map((t, i) => ({ name: `s${i}`, scope: "project", description: t, triggers: [], body: t }));
  for (const t of TEXTS) {
    const draft = { description: t, body: t };
    const got = closestSkill(draft, inv);
    let best = null;
    for (const s of inv) {
      const sc = oldScore(draft, s);
      if (!best || sc > best.score) best = { skill: s, score: sc };
    }
    assert.equal(got?.score ?? null, best?.score ?? null);
    assert.equal(got?.skill.name, best?.skill.name);
  }
  assert.equal(classifyOverlap(0.7), "update");
  assert.equal(classifyOverlap(0.45), "near");
  assert.equal(classifyOverlap(0.44), "new");
  assert.equal(closestSkill({ description: "x", body: "y" }, []), null);
});
