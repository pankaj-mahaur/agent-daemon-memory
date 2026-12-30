// How a plan is shown (plugin-packs-2 plan, 3.3 and 4.1). Three renderings of one record:
//   planView(...)   the text `plan_get` and the plan tools answer with: plugin-written status lines OUTSIDE the untrusted block (the
//                   progress, lint), then the plan's own text inside it through wrapUntrusted (kind "plan", origin "agent": a plan is the
//                   agent's own text, so it is shown like any recorded note)
//   planLine(...)   the one line at session start (numbers and a title capped at 40 characters)
//   planSummary(..) plain lines for `packs plan` in a terminal
// A plan has two states, "in progress" and "done", both counted from its checklist. Approval fields of an older version are not read.

import { untrustedInline, wrapUntrusted } from "../untrusted.mjs";
import { progress } from "./model.mjs";
import { lintLines } from "./lint.mjs";

/** "in progress 2/5", "done 5/5", or "in progress" for a plan with no checklist. */
export function stateWord(rec) {
  const p = progress(rec);
  if (!p.total) return "in progress";
  return `${p.done === p.total ? "done" : "in progress"} ${p.done}/${p.total}`;
}

/** The plan's own fields as lines of the untrusted block: one field per item, so a long plan stays readable. */
function fields(rec) {
  const f = { title: rec.title, goal: rec.goal };
  (rec.files ?? []).forEach((x, i) => (f[`file_${i + 1}`] = `${x.mode} ${x.path ?? x.glob}`));
  (rec.checklist ?? []).forEach((x, i) => (f[`step_${i + 1}`] = `[${x.done ? "x" : " "}] ${x.text}`));
  (rec.acceptance ?? []).forEach((x, i) => (f[`accept_${i + 1}`] = x));
  (rec.risks ?? []).forEach((x, i) => (f[`risk_${i + 1}`] = x));
  (rec.notes ?? []).forEach((x, i) => (f[`note_${i + 1}`] = x.text));
  return f;
}

/** The text of a plan answer. `lint` is lintPlan(record). */
export function planView(rec, lint = null, { header = "" } = {}) {
  const n = (rec.files ?? []).length;
  const head = `${header ? `${header} ` : ""}Plan (id ${rec.id}): ${stateWord(rec)}; ${n} file${n === 1 ? "" : "s"} listed.`;
  const block = wrapUntrusted("plan", fields(rec), { maxChars: 7000, perField: 240 });
  return [head, block, ...(lint ? lintLines(lint) : [])].join("\n");
}

/** The session-start line, in a full and a short form: { full, short }. */
export function planLine(rec) {
  const word = stateWord(rec);
  const title = untrustedInline("plan", rec.title, { maxChars: 40 });
  return { full: `plan ${word}${title ? `: ${title}` : ""}; plan_get`, short: `plan ${word}; plan_get` };
}

/** Plain lines for a terminal (`packs plan`). The plan's text is the agent's, so it is cleaned to one line each. */
export function planSummary(rec, lint = null) {
  const line = (s) => String(s ?? "").replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/g, " ").trim();
  const out = [`${rec.id}  ${stateWord(rec)}  ${line(rec.title)}`, `  goal: ${line(rec.goal)}`];
  for (const x of rec.files ?? []) out.push(`  ${x.mode.padEnd(4)} ${line(x.path ?? x.glob)}`);
  (rec.checklist ?? []).forEach((x, i) => out.push(`  ${i + 1}. [${x.done ? "x" : " "}] ${line(x.text)}`));
  (rec.acceptance ?? []).forEach((x) => out.push(`  accept: ${line(x)}`));
  (rec.risks ?? []).forEach((x) => out.push(`  risk: ${line(x)}`));
  if (lint) out.push(...lintLines(lint).map((l) => `  ${l}`));
  return out;
}
