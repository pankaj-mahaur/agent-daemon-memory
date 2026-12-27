// What a proposal's target looks like on disk now, so the queue can tell that it changed
// since the proposal was made (13 §6: a changed target makes the proposal `outdated` at once).
// Read-only. Used by the sweep at session start and at review.

import fs from "node:fs";
import { KINDS, slotOf } from "./kinds.mjs";
import { skillsDir } from "./skills.mjs";
import { planRetire, planRule } from "./instr.mjs";
import { backlogLine, evalText, resolveBacklog, resolveEval, resolveRetire, retireDiff } from "./places.mjs";
import { resolveDocTarget } from "./docs.mjs";
import { readExact, sha256Bytes } from "./util.mjs";
import { applyEdits, unifiedDiff } from "./diff.mjs";
import path from "node:path";

// The hash of the raw bytes, and only of a file that is valid UTF-8 text writing back unchanged (any other is null: left alone).
const shaOf = (file) => {
  const g = readExact(file);
  return g.raw ? sha256Bytes(g.raw) : null;
};

/**
 * The target's current state, comparable with the proposal's `base_sha256`:
 * the file's sha256 for an edit; null when the file is absent; for a new file, null while it
 * doesn't exist (and a hash once it does, which differs from the null base). undefined: nothing to check.
 */
export function currentBase(cwd, p, env = process.env) {
  // A kind whose row has a target slot (a pack's) answers for itself; the core kinds below stay as they were.
  const own = slotOf(p.kind, "target")?.base;
  if (own) return own(cwd, p, env);
  const fam = KINDS[p.kind]?.family;
  if (p.kind === "skill-retire") {
    const r = resolveRetire(cwd, p.target, p.scope ?? "project", env);
    return r.ok ? r.tree : null;
  }
  if (p.kind === "eval-case") return resolveEval(cwd, p.target).ok ? null : "exists";
  if (fam === "skill") {
    if (p.kind === "skill-new") return ["project", "user"].some((s) => fs.existsSync(path.join(skillsDir(s, cwd, env), p.target, "SKILL.md"))) ? "exists" : null;
    return shaOf(path.join(skillsDir(p.scope ?? "project", cwd, env), p.target, "SKILL.md"));
  }
  if (fam === "doc") {
    if (p.kind === "doc-new") {
      const t = resolveDocTarget(cwd, p.target, { create: true });
      return t.ok ? null : "exists";
    }
    const t = resolveDocTarget(cwd, p.target, { create: false });
    return t.ok ? shaOf(t.abs) : null;
  }
  return undefined;
}

/** The target file's current text (an edit's file), or null. */
export function targetText(cwd, p, env = process.env) {
  const own = slotOf(p.kind, "target")?.text;
  if (own) return own(cwd, p, env);
  const fam = KINDS[p.kind]?.family;
  try {
    if (fam === "skill" && p.kind !== "skill-new") return readExact(path.join(skillsDir(p.scope ?? "project", cwd, env), p.target, "SKILL.md")).text ?? null;
    if (fam === "doc" && p.kind === "doc-update") {
      const t = resolveDocTarget(cwd, p.target, { create: false });
      return t.ok ? readExact(t.abs).text ?? null : null;
    }
  } catch {
    // unreadable
  }
  return null;
}

/**
 * The diff a proposal would produce right now, from its body or edits and the target as it is on
 * disk: what the user is shown and what apply checks the stored diff against. null when the target
 * can't be read; undefined-free for kinds with no file (those have no diff).
 * @returns {{text:string, lines:number, tooLarge:boolean}|null}
 */
export function expectedDiff(cwd, p, env = process.env) {
  const own = slotOf(p.kind, "target")?.diff;
  if (own) return own(cwd, p, env);
  const fam = KINDS[p.kind]?.family;
  if (p.kind === "skill-retire") {
    const r = resolveRetire(cwd, p.target, p.scope ?? "project", env);
    return r.ok ? retireDiff(r) : null;
  }
  if (p.kind === "eval-case") {
    const r = resolveEval(cwd, p.target);
    return r.ok ? unifiedDiff(null, evalText(p), { path: r.rel }) : null;
  }
  if (fam === "skill" && p.kind === "skill-new") return unifiedDiff(null, p.body ?? "", { path: `${p.target}/SKILL.md` });
  if (fam === "doc" && p.kind === "doc-new") return unifiedDiff(null, p.body ?? "", { path: p.target });
  const text = targetText(cwd, p, env);
  if (text === null) return null;
  const r = applyEdits(text, { edits: p.edits ?? [], append: p.append ?? "" });
  if (!r.ok) return null;
  return unifiedDiff(text, r.text, { path: fam === "skill" ? `${p.target}/SKILL.md` : p.target });
}

/**
 * The two texts a change to an existing skill is judged on: the target's current text and the text its edits would leave.
 * → { base, result }, or null for any other proposal, an unreadable target or edits that do not apply (those fail on their own).
 */
export function skillFiles(cwd, p, env = process.env) {
  if (p?.kind !== "skill-update" && p?.kind !== "skill-lesson") return null;
  const base = targetText(cwd, p, env);
  if (base === null) return null;
  const r = applyEdits(base, { edits: p.edits ?? [], append: p.append ?? "" });
  return r.ok ? { base, result: r.text } : null;
}

/**
 * What an append-only proposal (a rule, a backlog item) would add now: the text the review shows and apply writes
 * from. It is computed from the file as it is, never stored, because other proposals add to the same file.
 * → { ok:true, text } or { ok:false, why }
 */
export function previewAppend(cwd, p) {
  const own = slotOf(p.kind, "target")?.preview;
  if (own) return own(cwd, p);
  if (p.kind === "rule-retire") {
    const plan = planRetire(cwd, p);
    if (!plan.ok) return plan;
    return { ok: true, text: plan.diff.text, tooLarge: plan.diff.tooLarge };
  }
  if (p.kind === "rule-suggest") {
    const plan = planRule(cwd, p);
    if (!plan.ok) return plan;
    return { ok: true, text: plan.allSame ? "(that rule is already there)" : plan.diff.text, tooLarge: plan.diff.tooLarge };
  }
  if (p.kind === "backlog-item") {
    const r = resolveBacklog(cwd, p.target);
    if (!r.ok) return r;
    return { ok: true, text: `--- ${r.exists ? `a/${r.rel}` : "/dev/null"}\n+++ b/${r.rel}\n@@ appended @@\n+${backlogLine(p)}\n` };
  }
  return { ok: false, why: "nothing to preview" };
}
