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
/** `code` is the approve code as shown (approvalState().code). Only the user's own screens print it (statusScreen, `packs plan`): never a tool answer or a context line. */
export const approveCommand = (code) => `/${PRODUCT.plugin}:plan approve ${code} (Codex: $${PRODUCT.package}-plan approve ${code})`;
/** The typed command that shows the user the plan and its code. */
export const statusCommand = () => `/${PRODUCT.plugin}:plan status (Codex: $${PRODUCT.package}-plan status)`;

const iso = (t) => (Number.isFinite(t) ? new Date(t).toISOString().slice(0, 16).replace("T", " ") : "?");

export const STATE_WORD = Object.freeze({ approved: "approved", none: "not approved", void: "approval void", forged: "approval unverified" });

const HOW = () => `The user approves it by typing ${statusCommand()}, which shows them the plan and its approve code (only the user is shown the code: you never see it, so do not look for it, guess it or repeat any code), and then the approve line it shows.`;

/** The plugin's own sentence about the approval (never part of the untrusted block, and never carries the approve code). */
export function approvalSentence(state, record) {
  switch (state.state) {
    case "approved":
      return `approved by the user at ${iso(state.approval.at)} UTC. It holds while the title, goal, files, checklist and acceptance stay as they are; ticks, notes and risks do not change it.`;
    case "void":
      return `NOT approved: it was approved in an earlier version, and the title, goal, files, checklist or acceptance changed since. ${HOW()}`;
    case "forged":
      return `NOT approved: the record carries an approval that does not verify, so it is ignored. ${HOW()}`;
    default:
      return `not approved yet. ${HOW()} There is no tool that approves; ask them to, and wait.`;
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
  const head = [`${header ? `${header} ` : ""}Plan (id ${rec.id}): ${approvalSentence(state, rec)}`, `Progress ${p.done}/${p.total} checklist item${p.total === 1 ? "" : "s"}; ${(rec.files ?? []).length} file${(rec.files ?? []).length === 1 ? "" : "s"} listed.`];
  const block = wrapUntrusted("plan", fields(rec), { maxChars: 7000, perField: 240 });
  const tail = lint ? lintLines(lint) : [];
  return [...head, block, ...tail].join("\n");
}

/** The session-start line, in a full and a short form: { full, short }. It goes into the model's context, so it carries no approve code. */
export function planLine(rec, state) {
  const p = progress(rec);
  const prog = p.total ? ` ${p.done}/${p.total}` : "";
  const word = STATE_WORD[state.state] ?? STATE_WORD.none;
  const title = untrustedInline("plan", rec.title, { maxChars: 40 });
  return { full: `plan${prog}, ${word}${title ? `: ${title}` : ""}; plan_get`, short: `plan${prog} ${word}; plan_get` };
}

/**
 * What `/agent-daemon-memory:plan status` shows, answered by the prompt hook for the user alone (the prompt is blocked, so this text is never
 * in the model's context): the title, the counts, the first steps and acceptance items, screened one line each, and the approve code. The code
 * is shown here and in `packs plan` and nowhere else, so an agent cannot put a harmless summary beside a hostile plan's code.
 */
export function statusScreen(rec, state, lint = null, { steps = 5, accept = 3 } = {}) {
  const p = progress(rec);
  const one = (t, n = 110) => untrustedInline("plan", t, { maxChars: n }) || "[line withheld: it reads like an instruction]";
  const out = [`${PRODUCT.displayName}: plan, ${STATE_WORD[state.state] ?? STATE_WORD.none}`, `title: ${one(rec.title, 120)}`, `goal: ${one(rec.goal, 160)}`];
  out.push(`${(rec.files ?? []).length} files (${(rec.files ?? []).filter((f) => f.mode === "new").length} new), ${p.total} steps (${p.done} done), ${(rec.acceptance ?? []).length} acceptance items`);
  (rec.checklist ?? []).slice(0, steps).forEach((x, i) => out.push(`  ${i + 1}. [${x.done ? "x" : " "}] ${one(x.text)}`));
  if ((rec.checklist ?? []).length > steps) out.push(`  ... ${(rec.checklist ?? []).length - steps} more steps`);
  (rec.acceptance ?? []).slice(0, accept).forEach((x) => out.push(`  accept: ${one(x)}`));
  if ((rec.acceptance ?? []).length > accept) out.push(`  ... ${(rec.acceptance ?? []).length - accept} more acceptance items`);
  const warns = lint?.findings?.length ?? 0;
  if (warns) out.push(`lint: ${warns} finding${warns === 1 ? "" : "s"} (the agent can show them with plan_get)`);
  if (state.state === "approved") out.push("approved by you. It holds while the title, goal, files, checklist and acceptance stay as they are.");
  else if (state.code) out.push(`approve this version by typing:  ${approveCommand(state.code)}`);
  else out.push("this install has no approve code yet.");
  out.push("The full plan is in your terminal: packs plan.");
  return out.join("\n");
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
