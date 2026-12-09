// What a proposal's target looks like on disk now, so the queue can tell that it changed
// since the proposal was made (13 §6: a changed target makes the proposal `outdated` at once).
// Read-only. Used by the sweep at session start and at review.

import fs from "node:fs";
import { KINDS } from "./kinds.mjs";
import { skillsDir } from "./skills.mjs";
import { resolveDocTarget } from "./docs.mjs";
import { sha256 } from "./util.mjs";
import { applyEdits, unifiedDiff } from "./diff.mjs";
import path from "node:path";

const shaOf = (file) => {
  try {
    return sha256(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
};

/**
 * The target's current state, comparable with the proposal's `base_sha256`:
 * the file's sha256 for an edit; null when the file is absent; for a new file, null while it
 * doesn't exist (and a hash once it does, which differs from the null base). undefined: nothing to check.
 */
export function currentBase(cwd, p, env = process.env) {
  const fam = KINDS[p.kind]?.family;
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
  const fam = KINDS[p.kind]?.family;
  try {
    if (fam === "skill" && p.kind !== "skill-new") return fs.readFileSync(path.join(skillsDir(p.scope ?? "project", cwd, env), p.target, "SKILL.md"), "utf8");
    if (fam === "doc" && p.kind === "doc-update") {
      const t = resolveDocTarget(cwd, p.target, { create: false });
      return t.ok ? fs.readFileSync(t.abs, "utf8") : null;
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
  const fam = KINDS[p.kind]?.family;
  if (fam === "skill" && p.kind === "skill-new") return unifiedDiff(null, p.body ?? "", { path: `${p.target}/SKILL.md` });
  if (fam === "doc" && p.kind === "doc-new") return unifiedDiff(null, p.body ?? "", { path: p.target });
  const text = targetText(cwd, p, env);
  if (text === null) return null;
  const r = applyEdits(text, { edits: p.edits ?? [], append: p.append ?? "" });
  if (!r.ok) return null;
  return unifiedDiff(text, r.text, { path: fam === "skill" ? `${p.target}/SKILL.md` : p.target });
}
