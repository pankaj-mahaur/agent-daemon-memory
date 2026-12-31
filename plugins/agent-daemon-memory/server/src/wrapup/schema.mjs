// What the model is asked to return, and the validator that decides what of it is kept
// (13 §3 step 3, §4). One JSON object: { brief_id, proposals: [...] }, at most 8 proposals.
// The validator is the schema's only judge: unknown kinds, oversized or malformed
// proposals are dropped with a reason, never repaired by guessing.

import { KINDS, NOT_BUILT, KIND_NAMES, SKILL_NAME, bindKind, schemaLines, augmentsFor, frozenCopy } from "./kinds.mjs";
import { MAX_BODY, MAX_NONLEARNING_PER_SESSION, MAX_PER_SESSION } from "./util.mjs";
import { HIDDEN_CHARS } from "./screen.mjs";
import { checkTemplate } from "./docs.mjs";

export const LIMITS = Object.freeze({ title: 120, why: 400, evidence: 4, quote: 300, edits: 8, editText: 2000, append: 2000, text: 300, target: 200, hardProposals: 12, evalText: 1500, sources: 8, sourceUrl: 300, sourceFacts: 600 });
export const RETIRE_REASONS = Object.freeze(["cause-gone", "replaced-by-check", "superseded", "wrong"]);
export const MEMORY_TYPES = Object.freeze(["decision", "constraint", "convention", "pattern"]);
export const RULE_TARGETS = Object.freeze(["CLAUDE.md", "AGENTS.md", "both"]);
/** A rule is one plain line: no line break, no HTML comment (a managed block is made of those), no heading. */
export const ruleProblem = (t) => (HIDDEN_CHARS.test(t) ? "a rule holds no invisible or control characters" : /[\r\n\u2028\u2029]/.test(t) ? "a rule is one line" : /<!--|-->/.test(t) ? "a rule holds no HTML comment" : /^\s*#/.test(t) ? "a rule is no heading" : /agent-daemon:/i.test(t) ? "a rule never names a managed block" : null);

bindKind("schemaText", {
  "skill-new": ` skill-new:    "target": "<skill-name>" (lower-case, hyphens), "body": "<the whole SKILL.md with name and description front matter>"`,
  "skill-update": ` skill-update: "target": "<existing skill-name>", "edits": [{"old": "<text appearing once>", "new": "<text>"}] and/or "append": "<text>"`,
  "skill-lesson": ` skill-lesson: "target": "<existing skill-name>", "append": "<one short lesson, a bullet>"`,
  "doc-update": ` doc-update:   "target": "<project path of an existing doc>", "edits": [...] and/or "append": "<text>"  (say what shipped, never intent)`,
  "doc-new": ` doc-new:      "target": "docs/<file>.md" (an existing docs folder only), "body": "<the doc>", "template": "<catalog template id>" (optional: the body keeps every ## heading of it)`,
  learning: ` learning:     "text": "<one sentence, <=${LIMITS.text} chars>", "type": "pattern|gotcha|decision|tool|correction"`,
  handoff: ` handoff:      "body": "<state, next action, open questions, files touched>"`,
  "test-gap": ` test-gap:     "text": "<one line: what is untested or was fixed without a test>"`,
  "skill-retire": ` skill-retire: "target": "<existing skill-name>" (unused, failing or overlapping; the skill is moved to an archive, never deleted)`,
  "rule-suggest": ` rule-suggest: "target": "CLAUDE.md" | "AGENTS.md" | "both", "text": "<one line rule, <=${LIMITS.text} chars>" (a correction repeated, or a rule this session proved)`,
  "memory-file": ` memory-file:  "text": "<one sentence of lasting project context>", "type": "${MEMORY_TYPES.join("|")}"`,
  "recurring-mistake": ` recurring-mistake: "target": "<id of a repeated note from the brief>", "text": "<one sentence: the mistake to avoid>"`,
  "memory-stale": ` memory-stale: "target": "<id of a note from the brief>", "text": "<one sentence: what the session showed that contradicts it>"`,
  "backlog-item": ` backlog-item: "text": "<one line: a TODO or 'later' said in the session>"`,
  "eval-case": ` eval-case:    "target": "<case-name>" (lower-case, hyphens), "input": "<what was asked>", "expected": "<what should happen>"`,
  "setup-hint": ` setup-hint:   "text": "<one line the user does by hand: a repeated prompt, a missing ignore entry>" (shown only, never applied)`,
  "rule-retire": ` rule-retire:  "target": "CLAUDE.md" | "AGENTS.md" | "both", "text": "<the rule line as it is>", "reason": "${RETIRE_REASONS.join(" | ")}" (only a line an accepted rule-suggest added)`,
});

/** The schema as the brief states it to the model (short, no commands), assembled from the kind registry's schemaText rows. */
export function schemaText() {
  return `Return ONE JSON object, nothing else: {"brief_id": "<from this brief>", "proposals": [ ... ]} with at most ${MAX_PER_SESSION} proposals, of which at most ${MAX_NONLEARNING_PER_SESSION} may be of any kind but learning and recurring-mistake (those two are unlimited within the ${MAX_PER_SESSION}). Past the ${MAX_NONLEARNING_PER_SESSION}, the lowest-risk are kept (notes and handoffs before docs, docs before skills and rules; order breaks ties within a tier) and the rest are dropped. Each:
{"kind": one of ${KIND_NAMES.join(" | ")}, "title": "<=${LIMITS.title} chars", "why": "<=${LIMITS.why} chars: what in this session shows it", "confidence": 0..1,
 "evidence": ["<=${LIMITS.evidence} LITERAL quotes (<=${LIMITS.quote} chars each) copied from the typed turns, the final message or the git stat in this brief"], plus by kind:
${schemaLines().join("\n")}}
Rules: propose only what this session shows; a lesson listed as already captured is saved, so leave it out, in other words too; no secrets, no personal data; never name hooks, settings, CI, package scripts or .env files; do not edit any file yourself. A clean learning is in use at once, marked unreviewed; everything else is a draft.`;
}
export const SCHEMA_TEXT = schemaText();

const isStr = (v) => typeof v === "string";
const clean = (s) => String(s).replace(/\u0000/g, "");

/**
 * A skill proposal's web sources (packs-2 E4): a list of { url, facts } and nothing else (extra keys are dropped). Here only the shape and the
 * sizes are checked; whether web research is allowed at all, and the URL, quote and shell rules, are the research pack's checks (a `validate`
 * augment). → { ok: true, list } or { ok: false, why }.
 */
function cleanSources(raw) {
  if (!Array.isArray(raw)) return { ok: false, why: "sources is a list of { url, facts }" };
  if (raw.length > LIMITS.sources) return { ok: false, why: `more than ${LIMITS.sources} sources` };
  const list = [];
  for (const s of raw) {
    if (!s || typeof s !== "object" || Array.isArray(s) || !isStr(s.url) || !isStr(s.facts)) return { ok: false, why: "a source is { url, facts }, both text" };
    if (s.url.length > LIMITS.sourceUrl) return { ok: false, why: `a source url is over ${LIMITS.sourceUrl} characters` };
    if (s.facts.length > LIMITS.sourceFacts) return { ok: false, why: `a source's facts are over ${LIMITS.sourceFacts} characters` };
    list.push({ url: clean(s.url).trim(), facts: clean(s.facts).trim() });
  }
  return { ok: true, list };
}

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
 * The kind's own row can take over after the common fields (validate); a pack's augment rows then add checks (each gets a frozen copy of the
 * proposal and `{ env }`, the caller's environment: a check that reads a setting reads it from there).
 */
export function validateProposal(raw, { env = process.env } = {}) {
  const v = validateCore(raw);
  if (!v.ok) return v;
  // A new doc may name the template it follows (the core asks the pack that has templates; with none, the field is not read).
  if (v.p.kind === "doc-new" && raw.template !== undefined && raw.template !== null && raw.template !== "") {
    const t = checkTemplate(v.p.body, raw.template, { env });
    if (t && !t.ok) return t;
    if (t) v.p.template = raw.template;
  }
  // An augment judges a frozen copy and may only refuse; a check that throws refuses too.
  for (const check of augmentsFor(v.p.kind, "validate")) {
    let r;
    try {
      r = check(frozenCopy(v.p), { env });
    } catch {
      return { ok: false, why: "a check on this kind failed to run" };
    }
    if (r && r.ok === false) return { ok: false, why: String(r.why ?? "refused by a check on this kind").slice(0, 200) };
  }
  return v;
}

const bodyOf = (raw, p) => {
  if (!isStr(raw.body) || !raw.body.trim()) return { ok: false, why: "no body" };
  if (Buffer.byteLength(raw.body) > MAX_BODY) return { ok: false, why: `body over ${MAX_BODY / 1024} KB` };
  p.body = clean(raw.body);
  return null;
};

// The core kinds' own validation and tidy-up, bound onto their registry rows. A handoff is a body and nothing else (no target).
bindKind("validate", { handoff: (raw, p) => bodyOf(raw, p) ?? { ok: true, p } });
bindKind("validate", {
  "rule-retire": (raw, p) => {
    if (!isStr(raw.text) || raw.text.trim().length < 8 || raw.text.length > LIMITS.text) return { ok: false, why: `rule-retire: text is the rule line, 8 to ${LIMITS.text} characters` };
    const target = raw.target === undefined || raw.target === null || raw.target === "" ? "both" : raw.target;
    if (!RULE_TARGETS.includes(target)) return { ok: false, why: "a rule's target is CLAUDE.md, AGENTS.md or both" };
    if (!RETIRE_REASONS.includes(raw.reason)) return { ok: false, why: `rule-retire: reason is ${RETIRE_REASONS.join(", ")}` };
    const text = clean(raw.text).trim();
    const bad = ruleProblem(text);
    if (bad) return { ok: false, why: bad };
    return { ok: true, p: Object.assign(p, { text, target, reason: raw.reason }) };
  },
});
bindKind("normalize", {
  learning: (p, raw) => {
    p.type = ["pattern", "gotcha", "decision", "tool", "correction"].includes(raw.type) ? raw.type : "pattern";
  },
  "memory-file": (p, raw) => {
    p.type = MEMORY_TYPES.includes(raw.type) ? raw.type : "decision";
  },
  "backlog-item": (p) => {
    p.text = p.text.replace(/\s+/g, " ");
  },
});

function validateCore(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, why: "not an object" };
  const kind = raw.kind;
  if (NOT_BUILT.includes(kind)) return { ok: false, why: `${kind} proposals aren't supported yet` };
  if (!KINDS[kind]) return { ok: false, why: `unknown kind ${JSON.stringify(String(kind).slice(0, 30))}` };
  if (!isStr(raw.title) || !raw.title.trim()) return { ok: false, why: "no title" };
  const p = { kind, title: clean(raw.title).trim().slice(0, LIMITS.title), why: isStr(raw.why) ? clean(raw.why).trim().slice(0, LIMITS.why) : "" };
  const conf = Number(raw.confidence);
  p.confidence = Number.isFinite(conf) ? Math.min(1, Math.max(0, conf)) : 0.5;
  p.evidence = (Array.isArray(raw.evidence) ? raw.evidence : []).filter(isStr).map((q) => clean(q).trim().slice(0, LIMITS.quote)).filter(Boolean).slice(0, LIMITS.evidence);
  const row = KINDS[kind];
  // Web sources ride on a skill proposal only (the research pack judges them); any other kind has no use for them and they are dropped.
  if (row.family === "skill" && raw.sources !== undefined) {
    const src = cleanSources(raw.sources);
    if (!src.ok) return src;
    if (src.list.length) p.sources = src.list;
  }
  if (typeof row.validate === "function") return row.validate(raw, p, { LIMITS, clean, isStr });
  const needs = row.needs;
  if (needs === "text" || needs === "rule" || needs === "ref") {
    if (!isStr(raw.text) || raw.text.trim().length < 8) return { ok: false, why: "no text" };
    if (raw.text.length > LIMITS.text) return { ok: false, why: `text over ${LIMITS.text} chars` };
    p.text = clean(raw.text).trim();
    row.normalize?.(p, raw);
    if (needs === "rule") {
      const target = raw.target === undefined || raw.target === null || raw.target === "" ? "both" : raw.target;
      if (!RULE_TARGETS.includes(target)) return { ok: false, why: "a rule's target is CLAUDE.md, AGENTS.md or both" };
      const bad = ruleProblem(p.text);
      if (bad) return { ok: false, why: bad };
      p.target = target;
    }
    if (needs === "ref") {
      const id = typeof raw.target === "number" ? String(raw.target) : isStr(raw.target) ? raw.target.trim().replace(/^#/, "") : "";
      if (!/^\d{1,9}$/.test(id)) return { ok: false, why: "the target is the id of a note from the brief" };
      p.target = id;
    }
    return { ok: true, p };
  }
  if (needs === "eval") {
    if (!isStr(raw.target) || !SKILL_NAME.test(raw.target.trim())) return { ok: false, why: "an eval case's target is its name (lower-case letters, digits, hyphens)" };
    for (const f of ["input", "expected"]) {
      if (!isStr(raw[f]) || !raw[f].trim()) return { ok: false, why: `an eval case needs ${f}` };
      if (raw[f].length > LIMITS.evalText) return { ok: false, why: `${f} over ${LIMITS.evalText} chars` };
      p[f] = clean(raw[f]).trim();
    }
    p.target = raw.target.trim();
    return { ok: true, p };
  }
  if (needs === "body") {
    const bad = bodyOf(raw, p);
    if (bad) return bad;
  }
  if (!isStr(raw.target) || !raw.target.trim() || raw.target.length > LIMITS.target) return { ok: false, why: "no target" };
  p.target = clean(raw.target).trim();
  if (KINDS[kind].family === "skill" && !SKILL_NAME.test(p.target)) return { ok: false, why: "a skill's target is its name (lower-case letters, digits, hyphens)" };
  if (needs === "retire") return { ok: true, p };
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
