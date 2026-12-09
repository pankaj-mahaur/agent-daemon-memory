// How a plan is shown (plugin-packs-2 plan, 3.3 and 4.1). Three renderings of one record:
//   planView(...)   the text `plan_get` and the plan tools answer with: plugin-written status lines OUTSIDE the untrusted block (the
//                   approval state, the one-line way to approve, lint), then the plan's own text inside it through wrapUntrusted
//                   (kind "plan", origin "agent": a plan is the agent's own text, so it is shown like any recorded note)
//   planLine(...)   the one line at session start (numbers and a title capped at 40 characters)
//   planSummary(..) plain lines for `packs plan` in the user's own terminal
// The approval wording is "approved by you" only when approvalState says "approved"; a stored claim of approval that does not verify is
// said not to count.

import { PRODUCT } from "../../product.mjs";
import { untrustedInline, wrapUntrusted } from "../untrusted.mjs";
import { progress } from "./model.mjs";
import { lintLines } from "./lint.mjs";

/** What the user types, on each host: the one line that approves this plan version. */
/** `code` is the approve code as shown (approvalState().code). */
export const approveCommand = (code) => `/${PRODUCT.plugin}:plan approve ${code} (Codex: $${PRODUCT.package}-plan approve ${code})`;

const iso = (t) => (Number.isFinite(t) ? new Date(t).toISOString().slice(0, 16).replace("T", " ") : "?");

export const STATE_WORD = Object.freeze({ approved: "approved", none: "not approved", void: "approval void", forged: "approval unverified" });

/** The plugin's own sentence about the approval (never part of the untrusted block). */
export function approvalSentence(state, record) {
  switch (state.state) {
    case "approved":
      return `approved by the user at ${iso(state.approval.at)} UTC. It holds while the title, goal, files, checklist and acceptance stay as they are; ticks, notes and risks do not change it.`;
    case "void":
      return `NOT approved: it was approved in an earlier version, and the title, goal, files, checklist or acceptance changed since. The user approves this version by typing: ${approveCommand(state.code)}`;
    case "forged":
      return `NOT approved: the record carries an approval that does not verify, so it is ignored. The user approves by typing: ${approveCommand(state.code)}`;
    default:
      return `not approved yet. The user approves by typing, on one line: ${approveCommand(state.code)} (a typed line only the user can send; there is no tool for it, ask them for it and wait)`;
  }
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

/** The text of a plan answer. `state` is approvalState(record); `lint` is lintPlan(record). */
export function planView(rec, state, lint = null, { header = "" } = {}) {
  const p = progress(rec);
  const head = [`${header ? `${header} ` : ""}Plan ${state.code} (id ${rec.id}): ${approvalSentence(state, rec)}`, `Progress ${p.done}/${p.total} checklist item${p.total === 1 ? "" : "s"}; ${(rec.files ?? []).length} file${(rec.files ?? []).length === 1 ? "" : "s"} listed.`];
  const block = wrapUntrusted("plan", fields(rec), { maxChars: 7000, perField: 240 });
  const tail = lint ? lintLines(lint) : [];
  return [...head, block, ...tail].join("\n");
}

/** The session-start line, in a full and a short form: { full, short }. */
export function planLine(rec, state) {
  const h = state.code;
  const p = progress(rec);
  const prog = p.total ? ` ${p.done}/${p.total}` : "";
  const word = STATE_WORD[state.state] ?? STATE_WORD.none;
  const title = untrustedInline("plan", rec.title, { maxChars: 40 });
  return { full: `plan ${h}${prog}, ${word}${title ? `: ${title}` : ""}; plan_get`, short: `plan ${h}${prog} ${word}; plan_get` };
}

/** Plain lines for the user's own terminal (`packs plan`). The plan's text is the agent's, so it is cleaned to one line each. */
export function planSummary(rec, state, lint = null) {
  const p = progress(rec);
  const line = (s) => String(s ?? "").replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/g, " ").trim();
  const out = [`${state.code}  ${STATE_WORD[state.state]}  ${p.total ? `${p.done}/${p.total}  ` : ""}${line(rec.title)}`, `  goal: ${line(rec.goal)}`];
  for (const x of rec.files ?? []) out.push(`  ${x.mode.padEnd(4)} ${line(x.path ?? x.glob)}`);
  (rec.checklist ?? []).forEach((x, i) => out.push(`  ${i + 1}. [${x.done ? "x" : " "}] ${line(x.text)}`));
  (rec.acceptance ?? []).forEach((x) => out.push(`  accept: ${line(x)}`));
  if (lint) out.push(...lintLines(lint).map((l) => `  ${l}`));
  if (state.state !== "approved") out.push(`  approve it: type ${approveCommand(state.code)} in your coding agent`);
  return out;
}
