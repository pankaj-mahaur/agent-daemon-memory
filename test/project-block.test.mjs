// The project setup block (src/packs/project-block.mjs): pure text work. What is rendered, how a
// block is found and judged, and how it goes in and out of a file without touching another byte.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { PRODUCT } from "../src/product.mjs";
import { LINES, LINE_IDS, TEMPLATE_REVISION, addBlock, eolOf, findBlocks, judgeBlock, readBlock, removeBlock, renderBlock, replaceBlock } from "../src/packs/project-block.mjs";

const ALL = [...LINE_IDS];
const BASE = ["search", "correct", "owner"];
const START = `<!-- ${PRODUCT.package}:start`;
const END = `<!-- ${PRODUCT.package}:end -->`;

const only = (text) => {
  const f = findBlocks(text);
  assert.equal(f.problem, null, f.problem);
  assert.equal(f.blocks.length, 1);
  return f.blocks[0];
};

test("the full block stays within 25 lines and 1,500 characters, markers set apart by a blank line", () => {
  const lines = renderBlock(ALL).split("\n");
  assert.ok(lines.length <= 25, `${lines.length} lines`);
  assert.ok(lines.join("\n").length <= 1500, `${lines.join("\n").length} characters`);
  assert.ok(lines[0].startsWith(`${START} v${TEMPLATE_REVISION} `) && lines.at(-1) === END);
  assert.equal(lines[1], "", "a formatter adds this blank line if we don't");
  assert.equal(lines.at(-2), "");
});

test("the block holds no path, version, URL or environment value", () => {
  const block = renderBlock(ALL);
  assert.doesNotMatch(block, /https?:|[A-Za-z]:\\|\/home\/|\/Users\/|\$\{|\$[A-Z_]{3,}|\d+\.\d+\.\d+|~\//);
  assert.doesNotMatch(block, /\/flow:|\bflow:next\b/, "no host-only spelling");
});

test("changing a template line needs a new revision", () => {
  // A new fingerprint means the lines changed: bump TEMPLATE_REVISION, add the old wording to PAST_LINES,
  // then record the new value here.
  const fingerprint = createHash("sha256").update(renderBlock(ALL).split("\n").slice(1).join("\n")).digest("hex").slice(0, 12);
  assert.deepEqual([TEMPLATE_REVISION, fingerprint], [2, "08ce2743ceb4"]);
});

test("render then read gives current; line endings and a formatter's blank lines don't matter", () => {
  for (const text of [renderBlock(BASE), renderBlock(BASE, { eol: "\r\n" }), renderBlock(BASE).replace(/\n- /g, "\n\n- ").replace(/\n/g, "  \n")]) {
    const read = readBlock(only(text));
    assert.deepEqual(read.ids, BASE);
    assert.equal(read.edited, false, text);
    assert.equal(judgeBlock(read, BASE).state, "current");
  }
});

test("a changed line is edited; an older template with a right hash is outdated; a newer revision is newer", () => {
  const block = renderBlock(BASE);
  const edited = readBlock(only(block.replace("project fact", "project thing")));
  assert.equal(edited.edited, true);
  assert.equal(judgeBlock(edited, BASE).state, "edited");
  assert.equal(readBlock(only(block.replace("\n- ", "\n- my own rule\n- "))).edited, true);

  const rehash = (body, rev = TEMPLATE_REVISION) => {
    const sha = createHash("sha256").update(body.split("\n").map((l) => l.trimEnd()).filter(Boolean).join("\n")).digest("hex").slice(0, 8);
    return `${START} v${rev} ${sha} -->\n${body}\n${END}`;
  };
  const old = `\n## Old heading\n\n- an older line\n`;
  const past = [[null, "## Old heading"], ["search", "- an older line"]];
  const was = readBlock(only(rehash(old)), { past });
  assert.deepEqual([was.foreign, was.ids], [0, ["search"]]);
  assert.equal(judgeBlock(was, BASE).state, "outdated");
  // Lines no template ever had are somebody's own, whatever the fingerprint says.
  const unknown = readBlock(only(rehash(old)));
  assert.deepEqual([unknown.edited, unknown.foreign, judgeBlock(unknown, BASE).state], [false, 2, "edited"]);
  assert.equal(judgeBlock(readBlock(only(rehash(old, TEMPLATE_REVISION + 1))), BASE).state, "newer");
  assert.equal(judgeBlock(readBlock(only(`${START} -->\nby hand\n${END}`)), BASE).state, "edited");
});

test("a line this machine lacks is kept and named; --fresh drops it; a detected line that is missing is outdated", () => {
  const read = readBlock(only(renderBlock(["search", "correct", "map", "owner"])));
  const keep = judgeBlock(read, BASE);
  assert.equal(keep.state, "current");
  assert.deepEqual(keep.extra, ["map"]);
  const more = judgeBlock(read, ["search", "correct", "verify", "owner"]);
  assert.equal(more.state, "outdated");
  assert.deepEqual(more.ids, ["search", "correct", "map", "verify", "owner"], "union, in the template's order");
  const fresh = judgeBlock(read, BASE, { fresh: true });
  assert.equal(fresh.state, "outdated");
  assert.deepEqual(fresh.ids, BASE);
});

test("a missing marker and two blocks are reported; a marker quoted in a code fence or in a sentence is not one", () => {
  const block = renderBlock(BASE);
  assert.equal(findBlocks(block.replace(END, "")).problem, "unclosed");
  assert.equal(findBlocks(block.split("\n").slice(1).join("\n")).problem, "stray-end");
  assert.equal(findBlocks(`${block}\n\n${block}`).problem, "twice");
  assert.deepEqual(findBlocks(`\`\`\`\n${block}\n\`\`\`\n`).blocks, []);
  assert.deepEqual(findBlocks(`Write \`${END}\` after it.\n`).blocks, []);
  assert.equal(findBlocks(`\u{FEFF}${block}`).blocks.length, 1, "a byte order mark before the first marker");
});

test("add then remove leaves every byte as it was: LF, CRLF, BOM, no final newline, empty", () => {
  for (const original of ["a\nb\n", "a\r\nb\r\n", "\u{FEFF}a\nb\n", "a\nb", "a\r\nb", "a\n\n\n", ""]) {
    const eol = eolOf(original);
    const added = addBlock(original, renderBlock(BASE, { eol }), eol);
    assert.ok(added.startsWith(original), JSON.stringify(original));
    assert.equal(added.endsWith(eol), original === "" || original.endsWith("\n"), "a final newline is neither added nor taken away");
    if (eol === "\r\n") assert.doesNotMatch(added.replace(/\r\n/g, ""), /\n/, "our lines take the file's endings");
    assert.equal(removeBlock(added, only(added)), original, JSON.stringify(original));
  }
});

test("removing from the middle never glues or eats the user's lines", () => {
  const block = renderBlock(BASE);
  for (const [before, after] of [["text\n\n", "\n## Testing\n"], ["text\n", "## Testing\n"], ["", "## Testing\n"]]) {
    const text = `${before}${block}\n${after}`;
    const out = removeBlock(text, only(text));
    assert.match(out, /(^|\n)## Testing\n$/);
    if (before) assert.ok(out.startsWith("text\n"), JSON.stringify(out));
    assert.doesNotMatch(out, /\n\n\n/);
  }
});

test("replace touches only the span between the markers", () => {
  const text = `head\r\n\r\n${renderBlock(BASE, { eol: "\r\n" })}\r\ntail\nmixed\r\n`;
  const next = replaceBlock(text, only(text), renderBlock(ALL, { eol: "\r\n" }));
  assert.ok(next.startsWith("head\r\n\r\n") && next.endsWith("\r\ntail\nmixed\r\n"));
  assert.deepEqual(readBlock(only(next)).ids, ALL);
});

test("the line endings of a file are its majority", () => {
  assert.equal(eolOf("a\r\nb\r\nc\n"), "\r\n");
  assert.equal(eolOf("a\r\nb\nc\n"), "\n");
  assert.equal(eolOf(""), "\n");
});

test("every line is one bullet that names what it needs", () => {
  for (const id of LINE_IDS) assert.match(LINES[id], /^- [^\n]+$/, id);
});

test("finding markers stays fast on a 512 KiB line", () => {
  const text = `<!-- ${PRODUCT.package}:start ${" ".repeat(512 * 1024)}`;
  const t0 = process.hrtime.bigint();
  findBlocks(text);
  findBlocks(`${"<!-- ".repeat(100_000)}`);
  assert.ok(Number(process.hrtime.bigint() - t0) / 1e6 < 1000);
});
