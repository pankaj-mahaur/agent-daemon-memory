// rule-suggest (13 §4 row 9): one rule line added to the project's CLAUDE.md and/or AGENTS.md,
// OUTSIDE ad's managed blocks (the `agent-daemon:start|end` block ad init writes and the
// `agent-daemon:learnings:start|end` mirror). Pure text work plus a read-only look at the two
// files; apply.mjs writes. Nothing here touches a managed block: the rule goes under its own
// heading at the end of the file (or at the end of that heading's section), and what is written
// is refused unless every managed block of the file is byte for byte what it was.

import fs from "node:fs";
import path from "node:path";
import { inside, realOrResolved, sha256 } from "./util.mjs";
import { unifiedDiff } from "./diff.mjs";
import { excluded } from "./config.mjs";

export const INSTRUCTION_FILES = Object.freeze(["CLAUDE.md", "AGENTS.md"]);
export const RULES_HEADING = "## Rules from sessions (accepted in review)";

const MARKER = /<!--\s*agent-daemon:(learnings:)?(start|end)\s*-->/gi;

/**
 * The spans a managed block takes, markers included: [{start, end}]. Same reading as
 * memory/managed-blocks.mjs and failing closed the same way: a block never closed runs to the end of
 * the file (end: Infinity), blocks that overlap end only when each block opened inside is closed, a stray
 * end marker is no block.
 */
export function managedSpans(text) {
  const s = String(text ?? "");
  const spans = [];
  const open = new Set();
  let from = -1;
  for (const m of s.matchAll(MARKER)) {
    const kind = m[1] ? "learnings" : "init";
    if (m[2].toLowerCase() === "start") {
      if (open.size === 0) from = m.index;
      open.add(kind);
      continue;
    }
    if (open.size === 0) continue;
    open.delete(kind);
    if (open.size === 0) spans.push({ start: from, end: m.index + m[0].length });
  }
  if (open.size > 0) spans.push({ start: from, end: Infinity });
  return spans;
}

/** Is an insertion at `offset` inside a managed block? (At a block's very end it is outside; in an unclosed one it is inside.) */
const insideBlock = (spans, offset) => spans.some((sp) => offset > sp.start && offset < sp.end) || spans.some((sp) => sp.end === Infinity && offset >= sp.start);

/** The managed blocks' own text, in order. */
export const managedTexts = (text) => managedSpans(text).map((sp) => String(text).slice(sp.start, sp.end === Infinity ? undefined : sp.end));

/** The rule as the bullet that is written. */
export const ruleLine = (rule) => `- ${String(rule).replace(/^[-*]\s*/, "").replace(/\s+/g, " ").trim()}`;

/**
 * Where and how the rule goes into one file's text. → { ok:true, text, same } (same: the rule is already there) or { ok:false, why }.
 * The caller gets a refusal rather than a guess whenever a managed block could be touched.
 */
export function insertRule(text, rule) {
  const src = String(text);
  const line = ruleLine(rule);
  const eol = src.includes("\r\n") ? "\r\n" : "\n";
  const spans = managedSpans(src);
  if (spans.some((sp) => sp.end === Infinity)) return { ok: false, why: "a managed block in that file is never closed, so nothing can safely be added after it" };
  const norm = (t) => t.replace(/\s+/g, " ").trim();
  const outside = (offset) => !insideBlock(spans, offset);
  // The rule is already there (outside a block)?
  let off = 0;
  for (const l of src.split(/(?<=\n)/)) {
    if (outside(off) && norm(l) === norm(line)) return { ok: true, text: src, same: true };
    off += l.length;
  }
  // The heading we write, outside every block.
  let headAt = -1;
  const headRe = new RegExp(`^${RULES_HEADING.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[ \\t]*\\r?$`, "gm");
  for (const m of src.matchAll(headRe)) if (outside(m.index)) headAt = m.index;
  let next;
  if (headAt >= 0) {
    // The end of its section: the next heading outside a block, or the end of the file; after the last text line.
    const after = headAt + RULES_HEADING.length;
    let end = src.length;
    for (const m of src.slice(after).matchAll(/^#{1,6}[ \t]/gm)) {
      if (outside(after + m.index)) {
        end = after + m.index;
        break;
      }
    }
    // Back over blank lines before the next heading.
    let at = end;
    while (at > after && /\s/.test(src[at - 1])) at--;
    // `at` sits right after the last text of the section; the new bullet goes on the next line.
    const lineEnd = src.indexOf("\n", at);
    const insertAt = lineEnd < 0 || lineEnd >= end ? at : lineEnd + 1;
    if (!outside(insertAt) || !outside(at)) return { ok: false, why: "the place for the rule is inside a managed block" };
    next = insertAt === at ? `${src.slice(0, at)}${eol}${line}${src.slice(at)}` : `${src.slice(0, insertAt)}${line}${eol}${src.slice(insertAt)}`;
  } else {
    // At the end of the file, after a blank line. The end of the file is outside every closed block.
    if (!outside(src.length) && spans.length) return { ok: false, why: "the end of that file is inside a managed block" };
    const body = src.replace(/\s*$/, "");
    next = `${body}${body ? `${eol}${eol}` : ""}${RULES_HEADING}${eol}${eol}${line}${eol}`;
  }
  // Every managed block must be what it was, and none may have been made or lost.
  const before = managedTexts(src);
  const now = managedTexts(next);
  if (before.length !== now.length || before.some((b, i) => b !== now[i])) return { ok: false, why: "that would change a managed block: refused" };
  return { ok: true, text: next, same: false };
}

/**
 * The files a rule goes to. → { ok:true, files:[{name, abs, text, sha}] } or { ok:false, why }.
 * Only CLAUDE.md and AGENTS.md at the project's root, regular files (no link), really inside the project.
 * `both` means whichever of the two exist, at least one.
 */
export function ruleFiles(cwd, target) {
  const root = realOrResolved(cwd);
  const names = target === "both" ? INSTRUCTION_FILES : INSTRUCTION_FILES.includes(target) ? [target] : null;
  if (!names) return { ok: false, why: "a rule's target is CLAUDE.md, AGENTS.md or both" };
  const files = [];
  for (const name of names) {
    // A file the user put out of bounds (config wrapup exclude CLAUDE.md) is not written, `both` or not.
    if (excluded(name)) {
      if (target !== "both") return { ok: false, why: `${name} is excluded in your settings` };
      continue;
    }
    const abs = path.join(root, name);
    let st;
    try {
      st = fs.lstatSync(abs);
    } catch {
      if (target !== "both") return { ok: false, why: `${name} doesn't exist in this project: create it yourself first` };
      continue;
    }
    if (st.isSymbolicLink() || !st.isFile()) return { ok: false, why: `${name} is not a plain file (a link, or a folder)` };
    if (!inside(root, realOrResolved(abs))) return { ok: false, why: `${name} is outside the project` };
    if (st.size > 400_000) return { ok: false, why: `${name} is too large to edit here` };
    const text = fs.readFileSync(abs, "utf8");
    files.push({ name, abs, text, sha: sha256(text) });
  }
  if (!files.length) return { ok: false, why: "neither CLAUDE.md nor AGENTS.md exists in this project: create one yourself first" };
  return { ok: true, files };
}

/**
 * What a rule would do to each file now: the plan apply writes and review shows. Deterministic from the rule and the files.
 * → { ok:true, items:[{name, abs, before, next, same, diff}], diff:{text, lines, tooLarge}, allSame } or { ok:false, why }
 */
export function planRule(cwd, p) {
  const found = ruleFiles(cwd, p.target);
  if (!found.ok) return found;
  const items = [];
  for (const f of found.files) {
    const r = insertRule(f.text, p.text);
    if (!r.ok) return { ok: false, why: `${f.name}: ${r.why}` };
    items.push({ name: f.name, abs: f.abs, before: f.text, next: r.text, same: r.same, sha: f.sha });
  }
  const changed = items.filter((i) => !i.same);
  const parts = changed.map((i) => unifiedDiff(i.before, i.next, { path: i.name }));
  const diff = { text: parts.map((d) => d.text).join(""), lines: parts.reduce((n, d) => n + d.lines, 0), tooLarge: parts.some((d) => d.tooLarge) };
  return { ok: true, items, diff, allSame: changed.length === 0 };
}
