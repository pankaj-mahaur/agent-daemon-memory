// The line-based three-way merge behind a merging catalog update: it merges only what cannot be
// misread, and a conflict gives no text at all, so nothing with markers reaches the user's file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MERGE_MAX_LINES, merge3 } from "../src/catalog/runtime/merge3.mjs";

const lines = (...l) => l.map((x) => `${x}\n`).join("");
const BASE = lines("# Orchard", "", "one", "two", "three", "", "tail");
const edit = (text, from, to) => text.replace(`${from}\n`, `${to}\n`);

test("changes in different places merge; a side that did not change gives the other", () => {
  const mine = edit(BASE, "one", "one, mine");
  const theirs = edit(BASE, "tail", "tail, theirs");
  assert.deepEqual(merge3(BASE, mine, theirs), { ok: true, text: edit(mine, "tail", "tail, theirs") });
  assert.deepEqual(merge3(BASE, BASE, theirs), { ok: true, text: theirs });
  assert.deepEqual(merge3(BASE, mine, BASE), { ok: true, text: mine });
  assert.deepEqual(merge3(BASE, BASE, BASE), { ok: true, text: BASE });
});

test("the same edit on both sides is taken once", () => {
  const same = edit(BASE, "two", "2");
  assert.deepEqual(merge3(BASE, same, same), { ok: true, text: same });
  const mine = edit(same, "tail", "tail, mine");
  assert.deepEqual(merge3(BASE, mine, same), { ok: true, text: mine });
});

test("edits that overlap or touch are a conflict with no text", () => {
  const conflict = { ok: false, reason: "overlap" };
  assert.deepEqual(merge3(BASE, edit(BASE, "two", "mine"), edit(BASE, "two", "theirs")), conflict);
  assert.deepEqual(merge3(BASE, edit(BASE, "two", "mine"), edit(BASE, "three", "theirs")), conflict, "adjacent lines");
  assert.deepEqual(merge3(BASE, `${BASE}mine\n`, `${BASE}theirs\n`), conflict, "two insertions in one place");
  assert.deepEqual(merge3(BASE, edit(BASE, "two", "mine"), BASE.replace("two\n", "")), conflict, "edit against delete");
});

test("an empty base: one side's text is taken, two different texts conflict", () => {
  assert.deepEqual(merge3("", "", "new\n"), { ok: true, text: "new\n" });
  assert.deepEqual(merge3("", "new\n", "new\n"), { ok: true, text: "new\n" });
  assert.deepEqual(merge3("", "mine\n", "theirs\n"), { ok: false, reason: "overlap" });
});

test("the user's line endings and byte-order mark are kept", () => {
  const crlf = (t) => t.replaceAll("\n", "\r\n");
  const bom = "\u{FEFF}";
  const mine = bom + crlf(edit(BASE, "one", "mine"));
  const theirs = edit(BASE, "tail", "theirs");
  assert.deepEqual(merge3(BASE, mine, theirs), { ok: true, text: bom + crlf(edit(edit(BASE, "one", "mine"), "tail", "theirs")) });
  assert.deepEqual(merge3(BASE, crlf(BASE), theirs), { ok: true, text: crlf(theirs) }, "only theirs changed");
});

test("a missing newline at the end survives, and appended lines never join the line before", () => {
  const open = "a\nb\nc";
  assert.deepEqual(merge3(open, "A\nb\nc", "a\nb\nc\nd"), { ok: true, text: "A\nb\nc\nd" });
  assert.deepEqual(merge3("a\nb\nc\n", "A\nb\nc\n", "a\nb\nc"), { ok: true, text: "A\nb\nc" });
});

test("past the line cap, or too different to align, it is a conflict", () => {
  const many = (n, word) => Array.from({ length: n }, (_, i) => `${word} ${i}\n`).join("");
  const big = many(MERGE_MAX_LINES + 1, "line");
  assert.deepEqual(merge3(big, `top\n${big}`, `${big}end\n`), { ok: false, reason: "too-long" });
  const base = `head\n${many(1000, "old")}tail\n`;
  const rewritten = `head\n${many(1000, "new")}tail\n`;
  assert.deepEqual(merge3(base, rewritten, `${base}more\n`), { ok: false, reason: "too-different" });
});

test("a repeated line removed by both sides is removed once, wherever each diff put it", () => {
  const run = ["# t", "intro", "```", "- run", "- run", "- run", "```", "end", "tail"];
  const two = ["# t", "intro", "```", "- run", "- run", "```", "end", "tail"];
  const mine = lines(...two.slice(0, -1), "tail mine");
  const theirs = lines("# T2", ...two.slice(1));
  assert.deepEqual(merge3(lines(...run), mine, theirs), { ok: true, text: lines("# T2", ...two.slice(1, -1), "tail mine") });
  // One side removes one of the run, the other two: which lines stay is a guess.
  const one = lines(...run.slice(0, 3), "- run", ...run.slice(6));
  assert.deepEqual(merge3(lines(...run), mine, one), { ok: false, reason: "overlap" });
});
