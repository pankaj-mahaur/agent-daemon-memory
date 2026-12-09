// Skills and docs the loop knows about: the inventory of skills in the project's
// .claude/skills and the user's skills folder (the two places apply may write), and the
// deterministic overlap used to dedup a drafted skill against them (13 §5.4: the model's
// claim "this is new" is never trusted).
//
// Overlap blends two scores, as skill-author does: trigger-phrase overlap (the overlap
// coefficient of the description words) and body keyword overlap (how many of the draft's
// five most frequent words the existing skill's text holds). 70% or more: the draft is
// rewritten into an update of that skill; 45-70%: it stays new, the closest match named.

import fs from "node:fs";
import path from "node:path";
import { claudeConfigDir } from "../env/host-dirs.mjs";
import { realOrResolved, inside } from "./util.mjs";

export const UPDATE_AT = 0.7;
export const NEAR_AT = 0.45;

const STOP = new Set("the and for with that this from when you your are was were have has had not but all any can use used using into than then them they their what which will would should could also only just very more most some such each other these those about after before over under between while where there here how why who whom whose its it's".split(" "));

/** Lower-case words of 3+ letters (digits kept), without stop words. */
export function tokens(text) {
  return String(text ?? "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/[\s-]+/)
    .filter((w) => w.length >= 3 && !STOP.has(w));
}

export function topKeywords(text, n = 5) {
  const freq = new Map();
  for (const w of tokens(text)) freq.set(w, (freq.get(w) ?? 0) + 1);
  return [...freq.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, n).map(([w]) => w);
}

/** Overlap coefficient of two word lists: |A ∩ B| / min(|A|, |B|). */
export function overlapCoefficient(a, b) {
  const A = new Set(a);
  const B = new Set(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / Math.min(A.size, B.size);
}

/** The blended score of a draft against one existing skill (0..1). */
export function overlapScore(draft, existing) {
  const trigger = overlapCoefficient(tokens(draft.description), tokens(`${existing.description} ${existing.triggers?.join(" ") ?? ""}`));
  const keys = topKeywords(draft.body, 5);
  const bodyWords = new Set(tokens(existing.body));
  const body = keys.length ? keys.filter((k) => bodyWords.has(k)).length / keys.length : 0;
  return 0.6 * trigger + 0.4 * body;
}

/** → "update" | "near" | "new" */
// A tiny epsilon: 0.6 * 0.5 + 0.4 is 0.7 on paper and not always in floating point.
const EPS = 1e-9;
export const classifyOverlap = (score) => (score >= UPDATE_AT - EPS ? "update" : score >= NEAR_AT - EPS ? "near" : "new");

/** Front matter of a SKILL.md: { name, description, triggers, body }. A file without one still has a body. */
export function parseSkill(text) {
  const t = String(text ?? "").replace(/^﻿/, "").replace(/\r\n/g, "\n");
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(t);
  const fm = m ? m[1] : "";
  const body = m ? m[2] : t;
  const field = (name) => {
    const re = new RegExp(`^${name}:[ \\t]*(.*)$`, "m");
    const hit = re.exec(fm);
    if (!hit) return "";
    let v = hit[1].trim();
    if (/^[|>][+-]?$/.test(v)) {
      const rest = fm.slice(hit.index + hit[0].length + 1).split("\n");
      const lines = [];
      for (const l of rest) {
        if (/^\s+\S/.test(l)) lines.push(l.trim());
        else break;
      }
      v = lines.join(" ");
    }
    return v.replace(/^["']|["']$/g, "");
  };
  const description = field("description");
  const when = field("when_to_use");
  const triggers = [...`${description} ${when}`.matchAll(/["“']([^"”']{3,60})["”']/g)].map((x) => x[1]);
  return { name: field("name"), description, triggers, body, hasFrontMatter: Boolean(m) };
}

export const projectSkillsDir = (cwd) => path.join(path.resolve(cwd), ".claude", "skills");
export const userSkillsDir = (env = process.env) => path.join(claudeConfigDir({ env }), "skills");

/** The folder for a scope. */
export const skillsDir = (scope, cwd, env = process.env) => (scope === "user" ? userSkillsDir(env) : projectSkillsDir(cwd));

/** Skills on disk: [{ name, scope, file, sha, description, triggers, body }]. A folder that isn't there is empty. */
export function inventory(cwd, { env = process.env, limit = 300 } = {}) {
  const out = [];
  for (const scope of ["project", "user"]) {
    const dir = skillsDir(scope, cwd, env);
    let names = [];
    try {
      names = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() || d.isSymbolicLink()).map((d) => d.name);
    } catch {
      continue;
    }
    for (const name of names.sort()) {
      const file = path.join(dir, name, "SKILL.md");
      let text;
      try {
        const real = realOrResolved(file);
        if (!inside(realOrResolved(dir), real)) continue; // a symlink out of the skills folder is not ours
        text = fs.readFileSync(real, "utf8");
      } catch {
        continue;
      }
      if (text.length > 400_000) continue;
      const s = parseSkill(text);
      out.push({ name, scope, file, description: s.description, triggers: s.triggers, body: s.body });
      if (out.length >= limit) return out;
    }
  }
  return out;
}

/** The best existing match for a draft: { skill, score, verdict } or null with no skills. */
export function closestSkill(draft, skills) {
  let best = null;
  for (const s of skills) {
    const score = overlapScore(draft, s);
    if (!best || score > best.score) best = { skill: s, score };
  }
  return best ? { ...best, verdict: classifyOverlap(best.score) } : null;
}
