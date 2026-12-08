// What the model is asked to return, and the validator that decides what of it is kept
// (13 §3 step 3, §4). One JSON object: { brief_id, proposals: [...] }, at most 8 proposals.
// The validator is the schema's only judge: unknown kinds, oversized or malformed
// proposals are dropped with a reason, never repaired by guessing.

import { KINDS, NOT_BUILT, KIND_NAMES, SKILL_NAME } from "./kinds.mjs";
import { MAX_BODY, MAX_PER_SESSION } from "./util.mjs";

export const LIMITS = Object.freeze({ title: 120, why: 400, evidence: 4, quote: 300, edits: 8, editText: 2000, append: 2000, text: 300, target: 200, hardProposals: 12 });

/** The schema as the brief states it to the model (short, no commands). */
export const SCHEMA_TEXT = `Return ONE JSON object, nothing else: {"brief_id": "<from this brief>", "proposals": [ ... ]} with at most ${MAX_PER_SESSION} proposals. Each:
{"kind": one of ${KIND_NAMES.join(" | ")}, "title": "<=${LIMITS.title} chars", "why": "<=${LIMITS.why} chars: what in this session shows it", "confidence": 0..1,
 "evidence": ["<=${LIMITS.evidence} LITERAL quotes (<=${LIMITS.quote} chars each) copied from the typed turns, the final message or the git stat in this brief"], plus by kind:
 skill-new:    "target": "<skill-name>" (lower-case, hyphens), "body": "<the whole SKILL.md with name and description front matter>"
 skill-update: "target": "<existing skill-name>", "edits": [{"old": "<text appearing once>", "new": "<text>"}] and/or "append": "<text>"
 skill-lesson: "target": "<existing skill-name>", "append": "<one short lesson, a bullet>"
 doc-update:   "target": "<project path of an existing doc>", "edits": [...] and/or "append": "<text>"  (say what shipped, never intent)
 doc-new:      "target": "docs/<file>.md" (an existing docs folder only), "body": "<the doc>"
 learning:     "text": "<one sentence, <=${LIMITS.text} chars>", "type": "pattern|gotcha|decision|tool|correction"
 handoff:      "body": "<state, next action, open questions, files touched>"
 test-gap:     "text": "<one line: what is untested or was fixed without a test>"}
Rules: propose only what this session shows; no secrets, no personal data; never name hooks, settings, CI, package scripts or .env files; do not edit any file yourself; the user reviews everything.`;

const isStr = (v) => typeof v === "string";
const clean = (s) => String(s).replace(/\u0000/g, "");

/**
 * Parse the model's answer: the JSON object, even wrapped in prose or a code fence.
 * @returns {{ok:true, value:object}|{ok:false, why:string}}
 */
export function parseAnswer(raw) {
  if (raw && typeof raw === "object") return { ok: true, value: raw };
  const text = String(raw ?? "").trim();
  if (!text) return { ok: false, why: "empty answer" };
  const tries = [text];
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  if (fence) tries.push(fence[1]);
  const a = text.indexOf("{");
  const b = text.lastIndexOf("}");
  if (a >= 0 && b > a) tries.push(text.slice(a, b + 1));
  for (const t of tries) {
    try {
      const v = JSON.parse(t);
      if (v && typeof v === "object" && !Array.isArray(v)) return { ok: true, value: v };
    } catch {
      // next
    }
  }
  return { ok: false, why: "not valid JSON" };
}

/**
 * Validate one proposal's shape. → { ok:true, p } (a cleaned copy) or { ok:false, why }.
 * Paths and file contents are checked later, against the disk (submit.mjs).
 */
export function validateProposal(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, why: "not an object" };
  const kind = raw.kind;
  if (NOT_BUILT.includes(kind)) return { ok: false, why: `${kind} proposals aren't supported yet` };
  if (!KINDS[kind]) return { ok: false, why: `unknown kind ${JSON.stringify(String(kind).slice(0, 30))}` };
  if (!isStr(raw.title) || !raw.title.trim()) return { ok: false, why: "no title" };
  const p = { kind, title: clean(raw.title).trim().slice(0, LIMITS.title), why: isStr(raw.why) ? clean(raw.why).trim().slice(0, LIMITS.why) : "" };
  const conf = Number(raw.confidence);
  p.confidence = Number.isFinite(conf) ? Math.min(1, Math.max(0, conf)) : 0.5;
  p.evidence = (Array.isArray(raw.evidence) ? raw.evidence : []).filter(isStr).map((q) => clean(q).trim().slice(0, LIMITS.quote)).filter(Boolean).slice(0, LIMITS.evidence);
  const needs = KINDS[kind].needs;
  if (needs === "text") {
    if (!isStr(raw.text) || raw.text.trim().length < 8) return { ok: false, why: "no text" };
    if (raw.text.length > LIMITS.text) return { ok: false, why: `text over ${LIMITS.text} chars` };
    p.text = clean(raw.text).trim();
    if (kind === "learning") p.type = ["pattern", "gotcha", "decision", "tool", "correction"].includes(raw.type) ? raw.type : "pattern";
    return { ok: true, p };
  }
  if (needs === "body") {
    if (!isStr(raw.body) || !raw.body.trim()) return { ok: false, why: "no body" };
    if (Buffer.byteLength(raw.body) > MAX_BODY) return { ok: false, why: `body over ${MAX_BODY / 1024} KB` };
    p.body = clean(raw.body);
  }
  if (kind === "handoff") return { ok: true, p };
  if (!isStr(raw.target) || !raw.target.trim() || raw.target.length > LIMITS.target) return { ok: false, why: "no target" };
  p.target = clean(raw.target).trim();
  if (KINDS[kind].family === "skill" && !SKILL_NAME.test(p.target)) return { ok: false, why: "a skill's target is its name (lower-case letters, digits, hyphens)" };
  if (needs === "append" || needs === "edits") {
    const edits = [];
    for (const e of Array.isArray(raw.edits) ? raw.edits.slice(0, LIMITS.edits) : []) {
      if (!e || !isStr(e.old) || !isStr(e.new) || !e.old.trim()) return { ok: false, why: "an edit needs old and new text" };
      if (e.old.length > LIMITS.editText || e.new.length > LIMITS.editText) return { ok: false, why: `an edit is over ${LIMITS.editText} chars` };
      edits.push({ old: clean(e.old), new: clean(e.new) });
    }
    const append = isStr(raw.append) ? clean(raw.append).trim() : "";
    if (append.length > LIMITS.append) return { ok: false, why: `append over ${LIMITS.append} chars` };
    if (needs === "append" && (!append || edits.length)) return { ok: false, why: "a skill lesson is one appended text" };
    if (!edits.length && !append) return { ok: false, why: "no edits and nothing to append" };
    p.edits = edits;
    p.append = append;
  }
  return { ok: true, p };
}
