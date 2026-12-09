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

/** The most the status screen's reason may hold: the plan record's own cap, so a full plan fits, and a longer one says what it left out. */
export const STATUS_CAP = 6 * 1024;

/**
 * What `/agent-daemon-memory:plan status` shows, answered by the prompt hook for the user alone (the prompt is blocked, so this text is never in
 * the model's context): everything the approval covers, one screened line each, in the order of the hash: the title, the goal, every file (mode
 * and path), every step, every acceptance item, then the approve code. The code is shown here and in `packs plan` and nowhere else, so an agent
 * cannot put a harmless summary beside a hostile plan's code. A line that reads like an instruction is withheld; if anything is withheld or does not fit in
 * STATUS_CAP, the line beside the approve line says how many items were not shown and to run `packs plan` first.
 */
export function statusScreen(rec, state, lint = null, { cap = STATUS_CAP } = {}) {
  const p = progress(rec);
  let hidden = 0;
  const one = (t, n) => {
    const x = untrustedInline("plan", t, { maxChars: n });
    if (x) return x;
    hidden++;
    return "[line withheld: it reads like an instruction]";
  };
  const head = [`${PRODUCT.displayName}: plan, ${STATE_WORD[state.state] ?? STATE_WORD.none}`, `title: ${one(rec.title, 120)}`, `goal: ${one(rec.goal, 300)}`];
  const warns = lint?.findings?.length ?? 0;
  const body = [
    ...(rec.files ?? []).map((f, i) => `  file ${i + 1}: ${f.mode} ${one(f.path ?? f.glob, 200)}`),
    ...(rec.checklist ?? []).map((x, i) => `  step ${i + 1}: [${x.done ? "x" : " "}] ${one(x.text, 160)}`),
    ...(rec.acceptance ?? []).map((x, i) => `  accept ${i + 1}: ${one(x, 160)}`),
  ];
  const counts = `${(rec.files ?? []).length} files (${(rec.files ?? []).filter((f) => f.mode === "new").length} new), ${p.total} steps (${p.done} done), ${(rec.acceptance ?? []).length} acceptance items`;
  const tail = [];
  if (warns) tail.push(`lint: ${warns} finding${warns === 1 ? "" : "s"} (the agent can show them with plan_get)`);
  // what is left of the cap after the fixed lines (the note about what is not shown is reserved too)
  const fixed = [...head, counts, ...tail].join("\n").length + 420;
  let used = fixed;
  const shown = [];
  for (const line of body) {
    if (used + line.length + 1 > cap) break;
    shown.push(line);
    used += line.length + 1;
  }
  const cut = body.length - shown.length;
  const notShown = cut + hidden;
  const final = [...head, counts, ...shown];
  if (cut) final.push(`  ... ${cut} more item${cut === 1 ? "" : "s"} below`);
  final.push(...tail);
  if (state.state === "approved") final.push("approved by you. It holds while the title, goal, files, checklist and acceptance stay as they are.");
  else {
    if (notShown) final.push(`(+${notShown} item${notShown === 1 ? "" : "s"} not shown: ${cut ? "too long for this screen" : "withheld"} \u2014 run \`packs plan\` in your terminal before approving)`);
    final.push(state.code ? `approve this version by typing:  ${approveCommand(state.code)}` : "this install has no approve code yet.");
  }
  final.push("The full plan is in your terminal: packs plan.");
  return final.join("\n");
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
