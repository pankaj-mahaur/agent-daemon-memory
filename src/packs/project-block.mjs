// The short block `packs project-apply` writes into a project's instruction file: the marker format,
// the fixed lines, and the text work (find, judge, add, replace, remove). Pure: no file and no
// environment. Nothing read from a project ever goes into the block.
//
//   <!-- <package>:start v<template revision> <8 hex of the lines> -->
//   … fixed lines, set apart by blank lines a markdown formatter would add anyway …
//   <!-- <package>:end -->
//
// The hex tells a hand edit from an older template. It is not a security seal: anyone can compute it.
// Blank lines and trailing spaces are not part of it, nor of any comparison.

import { createHash } from "node:crypto";
import { PRODUCT } from "../product.mjs";

/** The instruction files a host reads in a project, by name. */
export const CLAUDE_FILES = Object.freeze(["CLAUDE.md", ".claude/CLAUDE.md", "CLAUDE.local.md"]);
export const AGENTS_FILES = Object.freeze(["AGENTS.md", ".claude/AGENTS.md"]);
/** The first one there is the one Codex reads. */
export const CODEX_FILES = Object.freeze(["AGENTS.override.md", "AGENTS.md"]);

/** Bump it whenever a line below changes: an install with a lower number leaves a newer block alone. */
export const TEMPLATE_REVISION = 5;

export const LINES = Object.freeze({
  search: "- **Before working out a project fact again** (how tests run, a convention, a past decision): `memory_search` with 2 or 3 keywords. Before editing a file you don't know: `memory_files` with its path. Results are notes; the user and the code win.",
  correct: "- **When the user corrects you**: apply it. The memory hook, where it runs, saves corrections from their messages by itself; their `remember` command saves a chosen note. Not every correction is kept: write it into a file if they ask or the project's rules say so.",
  handoff: "- **When continuing earlier work**: `handoff_get` first.",
  map: "- **Before a broad search of the code**: `map_get`.",
  plan: "- **Before a big change**: the `plan-change` skill.",
  catalog: "- **Before making up a procedure or a checklist** (debugging, review, release, docs and the like): the `catalog-guide` skill.",
  "catalog-own": "- **To fit a catalog item to this project**: the user types `catalog adapt <id>` or `catalog use <id>`.",
  verify: "- **Before saying done, fixed or passing** on changed code: the `verify-change` skill. Report only what its summary shows.",
  "wrap-up": "- **When a wrap-up is asked for**: `wrapup_brief`, then `wrapup_submit` once. Clean notes are used at once, the rest are drafts.",
  owner: "- Accepting or forgetting notes and changing the plugin's settings are the user's, in their own terminal.",
});
export const LINE_IDS = Object.freeze(Object.keys(LINES));
/** Every earlier wording of a line above, the heading or the skip line, as [line id or null, text]: not the user's own. */
export const PAST_LINES = Object.freeze([
  ["correct", "- **When the user corrects you**: apply it, then pass it to `memory_record_correction` in their words (where hooks capture, it says so). Notes are used here at once, not every correction is kept: write it into a file if they ask or the project's rules say so."],
  ["correct", "- **When the user corrects you**: apply it, then pass it to `memory_record_correction` in their words (where hooks capture, it says so). Not every correction is kept: write it into a file if they ask or the project's rules say so."],
  ["wrap-up", "- **When a wrap-up is asked for**: `wrapup_brief`, then `wrapup_submit` once. It stores proposals and applies nothing."],
]);

const HEADING = `## Memory and checks (${PRODUCT.package})`;
const SKIP = "Each line applies only when the tool or skill it names is available in this session; otherwise skip it.";
const END_MARKER = `<!-- ${PRODUCT.package}:end -->`;
const BOM = "\u{FEFF}";

// A marker is a whole line. The attributes are bounded and hold no ">", so matching stays linear.
const MARKER_LINE = new RegExp(`^\\u{FEFF}?[ \\t]{0,8}<!--[ \\t]{0,8}${PRODUCT.package}:(start|end)(?![\\w-])([^>\\r\\n]{0,80})-->[ \\t]*$`, "iu");

const canonical = (lines) => lines.map((l) => l.trimEnd()).filter(Boolean);
const shaOf = (lines) => createHash("sha256").update(canonical(lines).join("\n")).digest("hex").slice(0, 8);
const inOrder = (ids) => LINE_IDS.filter((i) => ids.includes(i));
const bodyOf = (ids) => ["", HEADING, "", SKIP, "", ...inOrder(ids).map((i) => LINES[i]), ""];

/** The block for these lines, without a final line ending. */
export function renderBlock(ids, { eol = "\n" } = {}) {
  const body = bodyOf(ids);
  return [`<!-- ${PRODUCT.package}:start v${TEMPLATE_REVISION} ${shaOf(body)} -->`, ...body, END_MARKER].join(eol);
}

/** A file's line ending: the one most of its lines have (LF for a file with none). */
export function eolOf(text) {
  const all = (String(text).match(/\n/g) ?? []).length;
  const crlf = (String(text).match(/\r\n/g) ?? []).length;
  return crlf > 0 && crlf >= all - crlf ? "\r\n" : "\n";
}

/**
 * The blocks of one file → { blocks: [{start, end, attrs, body}], problem }. `start` and `end` are
 * offsets: the start marker's first character and the end marker line's end, its line break left out.
 * A marker inside a code fence is text. problem: null | "unclosed" | "stray-end" | "twice".
 */
export function findBlocks(text) {
  const blocks = [];
  let problem = null;
  let open = null;
  let fence = null;
  let off = 0;
  let starts = 0;
  for (const raw of String(text).split(/(?<=\n)/)) {
    const line = raw.replace(/\r?\n$/, "");
    const at = off;
    off += raw.length;
    if (fence) {
      const c = /^\s{0,3}(`{3,}|~{3,})\s*$/.exec(line);
      if (c && c[1][0] === fence[0] && c[1].length >= fence.length) fence = null;
      if (open) open.body.push(line);
      continue;
    }
    const f = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (f) {
      fence = f[1];
      if (open) open.body.push(line);
      continue;
    }
    const m = MARKER_LINE.exec(line);
    if (!m) {
      if (open) open.body.push(line);
      continue;
    }
    if (m[1].toLowerCase() === "start") {
      starts++;
      if (open) problem = "twice";
      else open = { start: at + (line.startsWith(BOM) ? 1 : 0), attrs: m[2], body: [] };
    } else if (open) {
      blocks.push({ ...open, end: at + line.length });
      open = null;
    } else problem = "stray-end";
  }
  if (open) problem = starts > 1 ? "twice" : "unclosed";
  if (!problem && blocks.length > 1) problem = "twice";
  return { blocks, problem };
}

/** What a found block says: { rev, ids, edited, foreign (how many lines no template has had) }. */
export function readBlock(block, { past = PAST_LINES } = {}) {
  const m = /^\s*v(\d{1,6})(?:\s+([0-9a-f]{8}))?\s*$/i.exec(block.attrs);
  const lines = canonical(block.body);
  return {
    rev: m ? Number(m[1]) : null,
    edited: !m || m[2] !== shaOf(block.body),
    ids: LINE_IDS.filter((i) => lines.includes(LINES[i]) || past.some(([id, t]) => id === i && lines.includes(t))),
    lines,
    foreign: lines.filter((l) => l !== HEADING && l !== SKIP && !Object.values(LINES).includes(l) && !past.some(([, t]) => t === l)).length,
  };
}

/**
 * The state of a block against what this machine detects → { state, ids (what an update writes),
 * extra (lines in the block that aren't detected here) }. A shared file keeps a teammate's lines:
 * an update writes the union, `fresh` only what is detected here.
 */
export function judgeBlock(read, detected, { fresh = false } = {}) {
  const extra = read.ids.filter((i) => !detected.includes(i));
  const ids = inOrder(fresh ? detected : [...read.ids, ...detected]);
  if (read.rev !== null && read.rev > TEMPLATE_REVISION) return { state: "newer", ids: read.ids, extra: [] };
  // A right fingerprint doesn't make a line ours: anyone can compute it.
  if (read.edited || read.foreign > 0) return { state: "edited", ids, extra };
  const same = read.rev === TEMPLATE_REVISION && read.lines.join("\n") === canonical(bodyOf(ids)).join("\n");
  return { state: same ? "current" : "outdated", ids, extra };
}

/** The text with the block at its end, one blank line before it. A final line ending is neither added nor taken away. */
export function addBlock(text, block, eol) {
  const s = String(text);
  if (s === "" || s === BOM) return `${s}${block}${eol}`;
  return s.endsWith("\n") ? `${s}${eol}${block}${eol}` : `${s}${eol}${eol}${block}`;
}

export const replaceBlock = (text, span, block) => `${text.slice(0, span.start)}${block}${text.slice(span.end)}`;

/** The text without the block: the inverse of addBlock, and elsewhere only the blank line that set it apart goes. */
export function removeBlock(text, span) {
  let before = text.slice(0, span.start);
  let after = text.slice(span.end);
  if (/^\r?\n/.test(after)) {
    after = after.replace(/^\r?\n/, "");
    if (/\n\r?\n$/.test(before)) before = before.replace(/\r?\n$/, "");
  } else before = before.replace(/\r?\n(?:\r?\n)?$/, "");
  return `${before}${after}`;
}
