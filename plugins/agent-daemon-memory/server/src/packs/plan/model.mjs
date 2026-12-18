// The plan record's shape, limits and hash (plugin-packs-2 plan, 4.1). Pure: no I/O, no seal.
//
//   {format:1, id, project, session, title<=120, goal<=300, files:[{path|glob, mode:"new"|"edit"}]<=40,
//    checklist:[{text<=160, done}]<=20, acceptance:[<=160]<=10, risks:[<=160]<=8, notes:[{text<=200, at}]<=20,
//    hash, created, updated, rounds:[], approval:null|{...}, waiver:null}
//
// `hash` covers what the user approves: the title, goal, files (path or glob, and mode), the checklist TEXTS and the acceptance
// criteria. A done tick, a note and the risks are outside it: they change as the work goes, and must not void an approval.

import { createHash } from "node:crypto";

export const LIMITS = Object.freeze({ title: 120, goal: 300, path: 200, files: 40, item: 160, checklist: 20, acceptance: 10, risks: 8, note: 200, notes: 20, record: 6 * 1024 });
export const MODES = Object.freeze(["new", "edit"]);
const GLOB = /[*?[\]{}]/;
const CTRL = /[\p{Cc}\p{Cf}\u{2028}\u{2029}]/gu;

/** One line of plain text: control and format characters become spaces, whitespace is folded and the ends trimmed. */
export const cleanLine = (s) => String(s ?? "").replace(CTRL, " ").replace(/\s+/g, " ").trim();

export class PlanInvalid extends Error {
  constructor(problems) {
    super(`the plan was not accepted: ${problems.join("; ")}`);
    this.name = "PlanInvalid";
    this.problems = problems;
  }
}

const text = (value, max, what, problems, { required = true } = {}) => {
  if (value === undefined || value === null) {
    if (required) problems.push(`${what} is required`);
    return "";
  }
  if (typeof value !== "string") {
    problems.push(`${what} must be text`);
    return "";
  }
  const t = cleanLine(value);
  if (!t) {
    if (required) problems.push(`${what} is empty`);
    return "";
  }
  if (t.length > max) {
    problems.push(`${what} is over ${max} characters`);
    return t.slice(0, max);
  }
  return t;
};

const list = (value, max, what, problems, { min = 0, itemMax }) => {
  if (value === undefined || value === null) {
    if (min > 0) problems.push(`${what} needs at least ${min}`);
    return [];
  }
  if (!Array.isArray(value)) {
    problems.push(`${what} must be a list`);
    return [];
  }
  if (value.length > max) problems.push(`${what} has more than ${max} items`);
  const out = value.slice(0, max).map((v, i) => text(v, itemMax, `${what} ${i + 1}`, problems));
  const kept = out.filter(Boolean);
  if (kept.length < min) problems.push(`${what} needs at least ${min}`);
  return kept;
};

/** One file entry: a plain repo-relative path, or a glob (it has a wildcard); the mode says whether the plan creates it or edits it. */
function fileEntry(v, i, problems) {
  if (!v || typeof v !== "object" || Array.isArray(v)) {
    problems.push(`file ${i + 1} must be {path, mode}`);
    return null;
  }
  const p = text(v.path, LIMITS.path, `file ${i + 1} path`, problems);
  const mode = typeof v.mode === "string" ? v.mode : "";
  if (!MODES.includes(mode)) problems.push(`file ${i + 1} mode must be new or edit`);
  if (!p || !MODES.includes(mode)) return null;
  return GLOB.test(p) ? { glob: p, mode } : { path: p, mode };
}

/**
 * The fields of a plan from caller input (a submit: all of them; an amend passes only what changes, so absent fields stay absent).
 * → the cleaned fields present in `input`. Throws PlanInvalid with every problem found.
 */
export function cleanFields(input, { partial = false } = {}) {
  const problems = [];
  const out = {};
  const has = (k) => input && Object.hasOwn(input, k) && input[k] !== undefined;
  const need = (k) => !partial || has(k);
  if (need("title")) out.title = text(input?.title, LIMITS.title, "title", problems);
  if (need("goal")) out.goal = text(input?.goal, LIMITS.goal, "goal", problems);
  if (need("files")) {
    const raw = input?.files;
    if (!Array.isArray(raw) || raw.length === 0) problems.push("files needs at least 1 {path, mode}");
    else {
      if (raw.length > LIMITS.files) problems.push(`files has more than ${LIMITS.files} items`);
      out.files = raw.slice(0, LIMITS.files).map((v, i) => fileEntry(v, i, problems)).filter(Boolean);
    }
  }
  if (need("checklist")) out.checklist = list(input?.checklist, LIMITS.checklist, "checklist", problems, { min: 0, itemMax: LIMITS.item });
  if (need("acceptance")) out.acceptance = list(input?.acceptance, LIMITS.acceptance, "acceptance", problems, { min: 1, itemMax: LIMITS.item });
  if (has("risks")) out.risks = list(input.risks, LIMITS.risks, "risks", problems, { min: 0, itemMax: LIMITS.item });
  if (problems.length) throw new PlanInvalid(problems);
  return out;
}

/** The text of every free-text field, for the secret check (the record is refused when one holds a secret). */
export const textsOf = (rec) => [rec.title, rec.goal, ...(rec.files ?? []).map((f) => f.path ?? f.glob), ...(rec.checklist ?? []).map((c) => c.text), ...(rec.acceptance ?? []), ...(rec.risks ?? []), ...(rec.notes ?? []).map((n) => n.text)].filter(Boolean);

/** The hashed fields, in one fixed shape (a field's order and keys never change what is signed). */
const hashed = (rec) => [rec.title ?? "", rec.goal ?? "", (rec.files ?? []).map((f) => [f.path ?? f.glob ?? "", f.glob ? "glob" : "path", f.mode]), (rec.checklist ?? []).map((c) => c.text), rec.acceptance ?? []];

/** sha256 over the title, goal, files, checklist texts and acceptance: recomputed from the fields, never taken from the record. */
export const hashOf = (rec) => createHash("sha256").update(`ad-plan-v1\0${JSON.stringify(hashed(rec))}`).digest("hex");
/** The short form of a hash (a display aid for ids and logs; what the user types is the keyed code below). */
export const hash8 = (hash) => String(hash).slice(0, 8);

/** The approve code as shown: 10 hex characters in two groups of 5 (the first 10 of the keyed code, see approval.mjs planCode). */
export const formatCode = (code) => (typeof code === "string" && code.length >= 10 ? `${code.slice(0, 5)}-${code.slice(5, 10)}` : "");

/** → { done, total } over the checklist. */
export const progress = (rec) => ({ done: (rec.checklist ?? []).filter((c) => c.done === true).length, total: (rec.checklist ?? []).length });

/** A new plan id: sortable by creation time, a plain file name. */
export const newPlanId = (now = Date.now(), rand = Math.random()) => `p-${Math.floor(now).toString(36).padStart(9, "0")}-${Math.floor(rand * 0xfffff).toString(16).padStart(5, "0")}`;
export const PLAN_ID = /^p-[0-9a-z]{9}-[0-9a-f]{5}$/;

/** The record's size as it is stored (without its seal): what the 6 KB cap measures. */
export const recordSize = (rec) => Buffer.byteLength(JSON.stringify(rec));
