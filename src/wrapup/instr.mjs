// rule-suggest (13 §4 row 9): one rule line added to the project's CLAUDE.md and/or AGENTS.md (and rule-retire, which takes such a line out),
// OUTSIDE every marked block (the `agent-daemon:start|end` block ad init writes, the
// `agent-daemon:learnings:start|end` mirror and the project setup block; one scanner,
// memory/managed-blocks.mjs). Pure text work plus a read-only look at the two
// files; apply.mjs writes. Nothing here touches a managed block: the rule goes under its own
// heading at the end of the file (or at the end of that heading's section), and what is written
// is refused unless every managed block of the file is byte for byte what it was.

import fs from "node:fs";
import path from "node:path";
import { inside, readExact, readJson, realOrResolved, sha256Bytes } from "./util.mjs";
import { unifiedDiff } from "./diff.mjs";
import { excluded } from "./config.mjs";
import { managedSpans } from "../memory/managed-blocks.mjs";
import { listProposals, undoFile } from "./store.mjs";
import { verifyJson } from "./sign.mjs";

export const INSTRUCTION_FILES = Object.freeze(["CLAUDE.md", "AGENTS.md"]);
export const RULES_HEADING = "## Rules from sessions (accepted in review)";

export { managedSpans };

/** Is an insertion at `offset` inside a managed block? (At a block's very end it is outside; in an unclosed one it is inside.) */
const insideBlock = (spans, offset) => spans.some((sp) => offset > sp.start && offset < sp.end) || spans.some((sp) => sp.end === Infinity && offset >= sp.start);

/** The managed blocks' own text, in order. */
export const managedTexts = (text) => managedSpans(text).map((sp) => String(text).slice(sp.start, sp.end === Infinity ? undefined : sp.end));

/** The rule as the bullet that is written. */
// Only a list marker (`-` or `*` followed by a space) is stripped: `**bold**` keeps its stars.
export const ruleLine = (rule) => `- ${String(rule).replace(/^[-*]\s+/, "").replace(/\s+/g, " ").trim()}`;

/**
 * Is the end of this text inside a code fence (an odd number of ``` or ~~~ lines) or an HTML comment never closed? A line added
 * there would be part of the code or the comment, not a rule or an item.
 */
export function openContext(text) {
  const s = String(text);
  // CommonMark: a fence opens with 3 or more of ` or ~ and closes only on a line of the same character, at least as long, with
  // nothing after it but spaces (a ``` line inside a ```` fence is text).
  let fence = null;
  for (const l of s.split(/\r?\n/)) {
    if (fence) {
      const c = /^\s{0,3}(`{3,}|~{3,})\s*$/.exec(l);
      if (c && c[1][0] === fence.ch && c[1].length >= fence.len) fence = null;
      continue;
    }
    const m = /^\s{0,3}(`{3,}|~{3,})/.exec(l);
    if (m) fence = { ch: m[1][0], len: m[1].length };
  }
  if (fence) return "a code fence is still open at that place";
  if (s.lastIndexOf("<!--") > s.lastIndexOf("-->")) return "an HTML comment is still open at that place";
  return null;
}

/** The text without one exact rule line (and the section heading if that leaves it empty); null when the line isn't there exactly once outside a block. */
export function removeRule(text, line) {
  const src = String(text);
  const spans = managedSpans(src);
  if (spans.some((sp) => sp.end === Infinity)) return null;
  const hits = [];
  let off = 0;
  for (const l of src.split(/(?<=\n)/)) {
    if (l.replace(/\r?\n$/, "") === line && !insideBlock(spans, off)) hits.push([off, l.length]);
    off += l.length;
  }
  if (hits.length !== 1) return null;
  let next = src.slice(0, hits[0][0]) + src.slice(hits[0][0] + hits[0][1]);
  // Our heading with nothing left under it goes too, with the blank line that set it apart.
  const headRe = new RegExp(`(\\r?\\n)?${RULES_HEADING.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[ \\t]*\\r?\\n(\\s*)(?=(#{1,6}[ \\t])|<!--[ \\t]*agent-daemon|$)`);
  const hm = headRe.exec(next);
  if (hm && !insideBlock(managedSpans(next), hm.index + (hm[1] ?? "").length)) next = next.slice(0, hm.index) + (next.slice(hm.index + hm[0].length).length ? "\n" : "") + next.slice(hm.index + hm[0].length);
  const before = managedTexts(src);
  const now = managedTexts(next);
  if (before.length !== now.length || before.some((b, i) => b !== now[i])) return null;
  return next;
}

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
  let placeAt = src.length;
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
    // A marked block ends the section too: a rule after it would read as the block's last item.
    for (const sp of spans) if (sp.start >= after && sp.start < end) end = sp.start;
    // Back over blank lines before the next heading.
    let at = end;
    while (at > after && /\s/.test(src[at - 1])) at--;
    // `at` sits right after the last text of the section; the new bullet goes on the next line.
    const lineEnd = src.indexOf("\n", at);
    const insertAt = lineEnd < 0 || lineEnd >= end ? at : lineEnd + 1;
    if (!outside(insertAt) || !outside(at)) return { ok: false, why: "the place for the rule is inside a managed block" };
    placeAt = insertAt;
    next = insertAt === at ? `${src.slice(0, at)}${eol}${line}${src.slice(at)}` : `${src.slice(0, insertAt)}${line}${eol}${src.slice(insertAt)}`;
  } else {
    // At the end of the file, after a blank line. The end of the file is outside every closed block.
    if (!outside(src.length) && spans.length) return { ok: false, why: "the end of that file is inside a managed block" };
    const body = src.replace(/\s*$/, "");
    next = `${body}${body ? `${eol}${eol}` : ""}${RULES_HEADING}${eol}${eol}${line}${eol}`;
  }
  // Not into code or a comment still open before the place the line goes.
  const open = openContext(src.slice(0, placeAt));
  if (open) return { ok: false, why: `${open}: refused` };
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
    // With `both`, a link to the other instruction file (AGENTS.md -> CLAUDE.md) is that file, which is written under its own name:
    // skipped. As the direct target, any link is refused.
    if (st.isSymbolicLink() && target === "both") {
      const other = INSTRUCTION_FILES.filter((n) => n !== name).map((n) => realOrResolved(path.join(root, n)));
      if (other.includes(realOrResolved(abs))) continue;
    }
    if (st.isSymbolicLink() || !st.isFile()) return { ok: false, why: `${name} is not a plain file (a link, or a folder)` };
    if (!inside(root, realOrResolved(abs))) return { ok: false, why: `${name} is outside the project` };
    if (st.size > 400_000) return { ok: false, why: `${name} is too large to edit here` };
    const got = readExact(abs);
    if (!got.text && got.text !== "") return { ok: false, why: `${name} isn't valid UTF-8 text, so it is left alone (writing it back would change other bytes)` };
    files.push({ name, abs, text: got.text, sha: sha256Bytes(got.raw) });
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

/** The rule lines accepted rule-suggests wrote here, as each signed undo record says: Set of `<file name>\0<line>`. */
function linesTheLoopWrote(cwd) {
  const out = new Set();
  for (const p of listProposals(cwd, { status: "applied", kinds: ["rule-suggest"] })) {
    const rec = readJson(undoFile(cwd, p.id));
    if (!rec || rec.kind !== "rule-suggest" || !Array.isArray(rec.ops) || !verifyJson({ id: rec.id, kind: rec.kind, ops: rec.ops }, rec.sig)) continue;
    for (const op of rec.ops) if (typeof op.rule === "string") out.add(`${path.basename(op.path)}\0${op.rule}`);
  }
  return out;
}

/**
 * The skills that lean on a rule line: they say it again, or they name the rule file it points to (its path, its file
 * name, or its id written as a name in backticks).
 * Taking the line out would leave them relying on something that is gone. -> their names, sorted.
 */
export function skillsLeaningOn(skills, rule) {
  const flat = (t) => String(t).replace(/\s+/g, " ").toLowerCase();
  const said = flat(ruleLine(rule).slice(2)).replace(/[.!]$/, "");
  // Bare, an id like "error-handling" is ordinary words, and a flagged retirement can't be applied.
  const marks = [...said.matchAll(/docs\/rules\/([a-z0-9][a-z0-9-]*)\.md/g)].flatMap(([file, id]) => [
    new RegExp(file.replace(".", "\\.")),
    new RegExp(`(?<![\\w-])${id}\\.md(?![\\w-])|\`${id}\``),
  ]);
  const leans = (s) => {
    const text = flat(`${s.description}\n${s.body}`);
    return text.includes(said) || marks.some((m) => m.test(text));
  };
  return [...new Set(skills.filter(leans).map((s) => s.name))].sort();
}

/**
 * What retiring a rule would do to each file now. Only a line the loop wrote, found exactly once outside every managed
 * block: a line written by hand is its writer's to remove. `both` takes it from whichever of the two files hold it.
 * → { ok:true, items:[{name, abs, before, next, diff}], diff:{text, lines, tooLarge} } or { ok:false, why }
 */
export function planRetire(cwd, p) {
  const found = ruleFiles(cwd, p.target);
  if (!found.ok) return found;
  const line = ruleLine(p.text);
  const wrote = linesTheLoopWrote(cwd);
  const ours = found.files.filter((f) => wrote.has(`${f.name}\0${line}`));
  if (!ours.length) return { ok: false, why: "that is not a line the loop added here: a line written by hand is removed by hand" };
  const items = [];
  for (const f of ours) {
    const next = removeRule(f.text, line);
    if (next !== null) items.push({ name: f.name, abs: f.abs, before: f.text, next });
  }
  if (!items.length) return { ok: false, why: "that line isn't there exactly once outside a managed block" };
  const parts = items.map((i) => unifiedDiff(i.before, i.next, { path: i.name }));
  return { ok: true, items, diff: { text: parts.map((d) => d.text).join(""), lines: parts.reduce((n, d) => n + d.lines, 0), tooLarge: parts.some((d) => d.tooLarge) } };
}
