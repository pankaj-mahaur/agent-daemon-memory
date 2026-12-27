// The text ad itself wrote into a user's instruction file (plan L4b, 04 + 07 T-L):
// `ad init`'s block (<!-- agent-daemon:start --> … <!-- agent-daemon:end -->) and
// the learnings mirror 3.x's digest wrote into CLAUDE.md
// (<!-- agent-daemon:learnings:start --> … <!-- agent-daemon:learnings:end -->).
// It is product text, never the user's rules, so imports and counts skip it.
//
// Fail closed: a block that is never closed runs to the end of the file (a cut
// block is still ad's text), and blocks that overlap or nest end only when every
// block opened inside them is closed. A stray end marker is dropped on its own.

import { PRODUCT } from "../product.mjs";

// The product's own project setup block (packs/project-block.mjs) is skipped the same way. Its
// markers count only at the start of a line, so a marker quoted in a sentence stays text.
const AD_MARKER = "<!--\\s*agent-daemon:(learnings:)?(start|end)\\s*-->";
const MEMORY_MARKER = `^\\u{FEFF}?[ \\t]{0,8}<!--[ \\t]{0,8}${PRODUCT.package}:(start|end)(?![\\w-])[^>\\r\\n]{0,80}-->`;
const MARKER = new RegExp(`${AD_MARKER}|${MEMORY_MARKER}`, "gimu");

/**
 * The marked blocks of a text → { spans: [{start, end, kinds}], strays: [{start, end}] }. Markers are
 * included; an unclosed block has end Infinity. kinds: "init", "learnings", "memory".
 */
export function scanManaged(text) {
  const s = String(text ?? "");
  const spans = [];
  const strays = [];
  const open = new Set(); // block kinds open at this point
  let cur = null;
  for (const m of s.matchAll(MARKER)) {
    const kind = m[3] ? "memory" : m[1] ? "learnings" : "init";
    if ((m[3] ?? m[2]).toLowerCase() === "start") {
      if (open.size === 0) cur = { start: m.index, end: Infinity, kinds: [] };
      open.add(kind);
      cur.kinds.push(kind);
      continue;
    }
    if (open.size === 0) {
      strays.push({ start: m.index, end: m.index + m[0].length });
      continue;
    }
    open.delete(kind);
    if (open.size === 0) {
      cur.end = m.index + m[0].length;
      spans.push(cur);
      cur = null;
    }
  }
  if (cur) spans.push(cur);
  return { spans, strays };
}

/** The spans alone, in order. */
export const managedSpans = (text) => scanManaged(text).spans;

/**
 * The text with every marked block removed, markers included. Line endings
 * are kept; a removed block leaves the line break before it.
 * @param {string} text
 * @returns {string}
 */
export function stripManaged(text) {
  const s = String(text ?? "");
  const { spans, strays } = scanManaged(s);
  let out = "";
  let at = 0; // where the kept text starts
  // A stray end marker is dropped on its own; a block still open runs to the end of the file.
  for (const cut of [...spans, ...strays].sort((a, b) => a.start - b.start)) {
    out += s.slice(at, cut.start);
    at = cut.end;
  }
  return at === Infinity ? out : out + s.slice(at);
}

/** Does the text hold any marker of a marked block? */
export const hasManaged = (text) => new RegExp(MARKER.source, "imu").test(String(text ?? ""));
