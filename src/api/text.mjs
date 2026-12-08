// Public API (./text): the pure text helpers a host's own half of session start and its
// hook dispatcher use, with no store, driver or hook imports (docs/api.md). Each is the
// package's own function, re-exported; nothing here reads or writes the store.

import fs from "node:fs";
import path from "node:path";

export { estimateTokens, BRIEF_BUDGET, UNTRUSTED_LINE } from "../memory/recall-render.mjs";
export { neutralizeText, neutralizeMemoryFile, stripPrivate } from "../digest/sanitize.mjs";
export { safeNoteText } from "../memory/render-safe.mjs";
export { stripManaged, hasManaged } from "../memory/managed-blocks.mjs";
export { withoutLessons } from "../memory/recall-lessons.mjs";

/** The project's memory folder, without side effects (async: loads the project-folder code on first use). */
export async function memoryFolder(cwd) {
  return (await import("../memory/recall-files.mjs")).memoryFolder(cwd);
}
export { HOST_IDS, hostId } from "../memory/host-ids.mjs";

export const MANAGED_START = "<!-- agent-daemon:start -->";
export const MANAGED_END = "<!-- agent-daemon:end -->";

/**
 * The text between a managed block's markers (markers excluded), or null when the file has
 * no complete block. start/end default to ad init's markers.
 */
export function readManagedBlock(text, { start = MANAGED_START, end = MANAGED_END } = {}) {
  const s = String(text ?? "");
  const a = s.indexOf(start);
  if (a === -1) return null;
  const b = s.indexOf(end, a + start.length);
  return b === -1 ? null : s.slice(a + start.length, b);
}

/**
 * `existing` with its managed block replaced by `block` (which carries its own markers);
 * the user's text around it is kept. No block yet: appended after a blank line. Empty file:
 * the block and a newline.
 */
export function replaceManagedBlock(existing, block, { start = MANAGED_START, end = MANAGED_END } = {}) {
  const s = String(existing ?? "");
  const b = String(block ?? "");
  if (!s) return b + "\n";
  const a = s.indexOf(start);
  const e = a === -1 ? -1 : s.indexOf(end, a + start.length);
  if (a !== -1 && e !== -1) return s.slice(0, a) + b + s.slice(e + end.length);
  return `${s.replace(/\s*$/, "")}\n\n${b}\n`;
}

/**
 * The memory files session start reads from a folder, in its order: activeContext.md,
 * MEMORY.md, then the other .md files sorted (no .template). Absolute paths; [] when the
 * folder can't be read.
 */
export function listMemoryFiles(dir) {
  let names;
  try {
    names = fs.readdirSync(dir).filter((e) => e.endsWith(".md") && !e.endsWith(".template"));
  } catch {
    return [];
  }
  const ordered = [
    ...names.filter((f) => /^activeContext\.md$/i.test(f)),
    ...names.filter((f) => /^MEMORY\.md$/i.test(f)),
    ...names.filter((f) => !/^(activeContext|MEMORY)\.md$/i.test(f)).sort(),
  ];
  return ordered.map((f) => path.join(dir, f));
}
