// Review of the wrap-up queue (13 §6): one queue, shown inside `review` (or alone with
// --wrapup). Rows are sorted handoff, notes, test gaps, docs, skills. The keys, typed here
// (a prompt per line, so it works in any terminal):
//   <numbers>  pick or unpick rows       a  pick the tier A and B rows on this page (docs included)
//   v <n>      view the diff or the draft, why, evidence, flags
//   e <n>      edit (your editor opens; the edit is screened again, and is what is stored and applied)
//   x <n>      reject (it is not proposed again)        n  next page      q  quit
//   y          apply what is picked (asks for the token first; a tier C row needs its own typed yes)
// Tier C rows (skills, rules) are never picked by `a` or by --accept-all: one by one, then one
// typed yes for the summary. A flagged row (the injection screen) can be viewed, edited until it
// is clean, or rejected, never applied. Applying is apply.mjs behind the review token.

import { neutralizeText } from "../digest/sanitize.mjs";
import { KINDS, kindsOfWord, tierOf, batchable } from "./kinds.mjs";
import { applyProposal, rejectProposal, undoProposal, undoRecord } from "./apply.mjs";
import { getProposal, listProposals, restore, sweep, updateProposal } from "./store.mjs";
import { currentBase, targetText } from "./targets.mjs";
import { resetReminder } from "./hooks.mjs";
import { validateProposal } from "./schema.mjs";
import { screenPrompt, FLAG_PHRASES } from "../memory/prompt-screen.mjs";
import { screenLearning } from "../digest/sanitize.mjs";
import { scrub } from "./scrub.mjs";
import { applyEdits, unifiedDiff } from "./diff.mjs";
import { sha256 } from "./util.mjs";

const PAGE = 10;
const ORDER = ["handoff", "learning", "test-gap", "doc", "skill"];
const rank = (p) => ORDER.indexOf(KINDS[p.kind]?.family ?? "skill");
const clean = (t, n = 200) => neutralizeText(String(t ?? ""), { maxChars: n }).replace(/\s+/g, " ").trim();

/** The queue's rows for display: pending first (sorted), then outdated ones dimmed. */
export function queueRows(cwd, { kinds = null, env = process.env, now = Date.now() } = {}) {
  sweep(cwd, { now, current: (p) => currentBase(cwd, p, env) });
  const pending = listProposals(cwd, { status: "pending", kinds }).sort((a, b) => rank(a) - rank(b) || (a.created ?? 0) - (b.created ?? 0));
  const outdated = listProposals(cwd, { status: "outdated", kinds });
  return { pending, outdated };
}

const rowLine = (p, n, picked) => {
  const k = KINDS[p.kind];
  const where = p.target ? ` ${p.target}${p.scope ? ` [${p.scope}]` : ""}` : "";
  const flag = p.flagged ? "  FLAGGED" : "";
  const dedup = p.rewritten_from ? `  (was ${p.rewritten_from}; overlaps an existing one)` : p.near ? `  (near ${p.near.name})` : "";
  return `${picked ? "[x]" : "[ ]"} ${String(n).padStart(2)}. ${k?.tier ?? "C"} ${(k?.label ?? p.kind).padEnd(12)} ${clean(p.title, 90)}${where}${flag}${dedup}`;
};

/** The text `v <n>` shows: neutralised, the diff or draft, why, evidence, flags. */
export function viewText(p) {
  const lines = [`${KINDS[p.kind]?.label ?? p.kind}: ${clean(p.title, 160)}`];
  if (p.why) lines.push(`why: ${clean(p.why, 400)}`);
  if (p.flagged) lines.push(`FLAGGED: ${p.flags.map((f) => clean(f, 100)).join("; ")} (it can't be applied: edit it until it is clean, or reject it)`);
  for (const q of p.evidence ?? []) lines.push(`evidence: "${clean(q, 300)}"`);
  if (p.rewritten_from) lines.push(`(this draft overlapped an existing ${p.rewritten_from === "skill-new" ? "skill" : "doc"}: it is shown as an edit of it)`);
  if (p.near) lines.push(`closest existing skill: ${clean(p.near.name, 80)} (${Math.round(p.near.score * 100)}% alike)`);
  if (p.diff) lines.push("", neutralizeText(p.diff, { maxChars: 12_000 }).trimEnd());
  else if (p.text) lines.push("", clean(p.text, 400));
  else if (p.body) lines.push("", neutralizeText(p.body, { maxChars: 6000 }).trimEnd());
  return lines.join("\n");
}

/**
 * The interactive and batch review of the wrap-up queue.
 * @param {object} o
 * @param {string} o.cwd
 * @param {(l:string)=>void} o.out
 * @param {(q:string)=>Promise<string|null>} o.ask
 * @param {()=>Promise<{token?:object, refused?:string}>} o.gate  the review token (only in the user's own terminal)
 * @param {boolean} o.isTTY
 * @param {(v:string)=>string} [o.command]
 * @param {{list?:boolean, kind?:string, acceptAll?:boolean, undo?:string, restore?:string}} [o.opts]
 * @param {(text:string)=>Promise<string|null>} [o.editText]  opens an editor; null when nothing was saved
 * @returns {Promise<number>} exit code
 */
export async function runWrapupReview({ cwd, out, ask, gate, isTTY, command = (v) => `review ${v}`, opts = {}, editText = null, env = process.env, now = Date.now() }) {
  const kinds = opts.kind ? kindsOfWord(opts.kind) : null;
  if (opts.kind && !kinds.length) {
    out(`review: no kind called ${clean(opts.kind, 40)} (kinds: ${Object.keys(KINDS).join(", ")}; or skills, docs, notes)`);
    return 1;
  }
  if (opts.restore) {
    const r = restore(cwd, opts.restore, { now });
    out(r.ok ? `Restored ${opts.restore}: it waits again for 14 days.` : `Can't restore ${clean(opts.restore, 40)}: ${r.why}.`);
    return r.ok ? 0 : 1;
  }
  if (opts.undo) {
    const g = await gate();
    if (!g.token) {
      out(g.refused ?? "undo needs your own terminal.");
      return 2;
    }
    const r = await undoProposal(cwd, opts.undo, { token: g.token, now });
    out(r.ok ? r.text : `Can't undo ${clean(opts.undo, 40)}: ${r.why}`);
    return r.ok ? 0 : 1;
  }
  const { pending, outdated } = queueRows(cwd, { kinds, env, now });
  if (opts.list || (!isTTY && !opts.acceptAll)) {
    if (!pending.length && !outdated.length) {
      out("Wrap-up: nothing waits.");
      return 0;
    }
    out(`Wrap-up proposals (${pending.length} waiting${outdated.length ? `, ${outdated.length} outdated` : ""}):`);
    pending.forEach((p, i) => out(rowLine(p, i + 1, false)));
    for (const p of outdated) out(`     --  ${clean(p.title, 90)}  (outdated: ${p.target ?? "its target"} changed since)`);
    out(opts.list ? `Review them in your own terminal: ${command("review")}` : "Not an interactive terminal: listing only.");
    return 0;
  }
  if (!pending.length) {
    out("Wrap-up: nothing waits for review.");
    return 0;
  }
  resetReminder(cwd);

  if (opts.acceptAll) return acceptAll({ cwd, pending, kinds, out, ask, gate, env, now });

  const picked = new Set();
  let page = 0;
  let rows = pending;
  const show = () => {
    const start = page * PAGE;
    out("");
    out(`Wrap-up proposals from this and earlier sessions (${rows.length}; page ${page + 1} of ${Math.max(1, Math.ceil(rows.length / PAGE))}):`);
    rows.slice(start, start + PAGE).forEach((p, i) => out(rowLine(p, start + i + 1, picked.has(p.id))));
    out("keys: numbers pick · a pick all tier A/B on this page · v N view · e N edit · x N reject · n next page · y apply picked · q quit");
  };
  show();
  for (;;) {
    const line = String((await ask("> ")) ?? "q").trim().toLowerCase();
    if (!line || line === "q") break;
    const start = page * PAGE;
    const pageRows = rows.slice(start, start + PAGE);
    const at = (s) => rows[Number(s) - 1];
    if (line === "n") {
      page = (page + 1) * PAGE >= rows.length ? 0 : page + 1;
      show();
    } else if (line === "a") {
      for (const p of pageRows) if (batchable(p.kind) && !p.flagged) picked.add(p.id);
      out(`Picked ${[...picked].length} (tier A and B; skills and rules stay unpicked: pick them by number).`);
      show();
    } else if (/^v\s+\d+$/.test(line)) {
      const p = at(line.split(/\s+/)[1]);
      out(p ? viewText(p) : "No such row.");
    } else if (/^x\s+\d+$/.test(line)) {
      const p = at(line.split(/\s+/)[1]);
      if (!p) out("No such row.");
      else {
        const g = await gate();
        if (!g.token) {
          out(g.refused ?? "rejecting needs your own terminal.");
          continue;
        }
        rejectProposal(cwd, p.id, { token: g.token, now });
        picked.delete(p.id);
        rows = rows.filter((r) => r.id !== p.id);
        out(`Rejected: ${clean(p.title, 80)}. It won't be proposed again.`);
        if (!rows.length) break;
        show();
      }
    } else if (/^e\s+\d+$/.test(line)) {
      const p = at(line.split(/\s+/)[1]);
      if (!p) out("No such row.");
      else if (!editText) out("Editing needs an editor in this terminal.");
      else {
        const r = await editProposal(cwd, p, { editText, env });
        out(r.ok ? `Edited${r.flagged ? " (still flagged: " + r.flags.join("; ") + ")" : ""}. It will be applied as you edited it.` : `Not changed: ${r.why}`);
        rows = rows.map((x) => (x.id === p.id ? getProposal(cwd, p.id) : x));
      }
    } else if (line === "y") {
      const chosen = rows.filter((p) => picked.has(p.id));
      if (!chosen.length) {
        out("Nothing picked.");
        continue;
      }
      const done = await applyPicked({ cwd, chosen, out, ask, gate, env, now });
      for (const id of done) {
        picked.delete(id);
        rows = rows.filter((r) => r.id !== id);
      }
      if (!rows.length) break;
      show();
    } else {
      for (const tok of line.split(/[\s,]+/)) {
        const p = /^\d+$/.test(tok) ? at(tok) : null;
        if (!p) {
          out(`? ${clean(tok, 20)}`);
          continue;
        }
        if (p.flagged) out(`Row ${tok} is flagged: it can't be picked (view it with v ${tok}).`);
        else if (picked.has(p.id)) picked.delete(p.id);
        else picked.add(p.id);
      }
      show();
    }
  }
  return 0;
}

async function applyPicked({ cwd, chosen, out, ask, gate, env, now }) {
  const tierC = chosen.filter((p) => tierOf(p.kind) === "C");
  // One typed yes for the summary of tier C rows (never as part of a batch key).
  const g = await gate();
  if (!g.token) {
    out(g.refused ?? "applying needs your own terminal.");
    return [];
  }
  const scopes = {};
  for (const p of chosen.filter((x) => x.kind === "skill-new")) {
    const a = String((await ask(`Where should the new skill "${clean(p.target, 60)}" go? p = this project (.claude/skills), u = your user skills folder, other = skip: `)) ?? "").trim().toLowerCase();
    scopes[p.id] = a === "p" ? "project" : a === "u" ? "user" : null;
  }
  if (tierC.length) {
    out(`These change what your agents do (${tierC.length}): ${tierC.map((p) => clean(p.title, 50)).join("; ")}`);
    const yes = String((await ask("Type yes to apply them: ")) ?? "").trim().toLowerCase();
    if (yes !== "yes") {
      out("Skills and rules not applied.");
      chosen = chosen.filter((p) => tierOf(p.kind) !== "C");
    }
  }
  const done = [];
  for (const p of chosen) {
    if (p.kind === "skill-new" && !scopes[p.id]) {
      out(`Skipped ${clean(p.title, 60)}: no location chosen.`);
      continue;
    }
    const r = await applyProposal(cwd, p.id, { token: g.token, scope: scopes[p.id] ?? null, env, now });
    out(r.ok ? `${r.text} (undo: review undo ${p.id})` : `Not applied: ${clean(p.title, 60)}: ${r.why}`);
    if (r.ok) done.push(p.id);
  }
  return done;
}

async function acceptAll({ cwd, pending, kinds, out, ask, gate, env, now }) {
  const eligible = pending.filter((p) => batchable(p.kind) && !p.flagged);
  if (kinds && kinds.every((k) => tierOf(k) === "C")) {
    out("Skills and rules are never accepted in a batch: review them one by one.");
    return 1;
  }
  if (!eligible.length) {
    out("Nothing to accept in a batch (skills, rules and flagged rows are reviewed one by one).");
    return 0;
  }
  const g = await gate();
  if (!g.token) {
    out(g.refused ?? "accepting needs your own terminal.");
    return 2;
  }
  out(`${eligible.length} proposal${eligible.length === 1 ? "" : "s"} would be applied:`);
  eligible.forEach((p, i) => out(rowLine(p, i + 1, true)));
  const typed = String((await ask(`Type ${eligible.length} to confirm: `)) ?? "").trim();
  if (typed !== String(eligible.length)) {
    out("Not confirmed: nothing applied.");
    return 1;
  }
  let ok = 0;
  for (const p of eligible) {
    const r = await applyProposal(cwd, p.id, { token: g.token, env, now });
    out(r.ok ? r.text : `Not applied: ${clean(p.title, 60)}: ${r.why}`);
    if (r.ok) ok++;
  }
  out(`${ok} of ${eligible.length} applied. Undo any with: review undo <id>`);
  return 0;
}

/** Edit a pending proposal's text in the user's editor: re-validated, scrubbed and screened like a new one. */
export async function editProposal(cwd, p, { editText, env = process.env }) {
  const field = p.body !== undefined ? "body" : p.text !== undefined ? "text" : p.append ? "append" : null;
  if (!field) return { ok: false, why: "this kind has nothing to edit by hand (it is a set of exact edits)" };
  const edited = await editText(String(p[field]));
  if (edited == null || edited === String(p[field])) return { ok: false, why: "no change" };
  const next = { ...p, [field]: scrub(edited, { max: 6 * 1024 }).text };
  const v = validateProposal(next);
  if (!v.ok) return { ok: false, why: v.why };
  const flags = [];
  for (const f of screenPrompt([next.title, next.why, next.body, next.text, next.append].filter(Boolean).join("\n"), { userWords: false }).flags) if (f !== "secret") flags.push(FLAG_PHRASES[f] ?? f);
  for (const r of screenLearning({ text: [next.body, next.text, next.append].filter(Boolean).join("\n") }).reasons) flags.push(r);
  // The diff shown is recomputed against the file as it is now.
  let diff = p.diff;
  let base = p.base_sha256;
  if (p.target && ["doc-update", "skill-update", "skill-lesson"].includes(p.kind)) {
    const text = targetText(cwd, p, env);
    if (text !== null) {
      const r = applyEdits(text, { edits: p.edits ?? [], append: next.append ?? "" });
      if (r.ok) diff = unifiedDiff(text, r.text, { path: p.target }).text;
      base = sha256(text);
    }
  } else if (field === "body") diff = unifiedDiff(null, next.body, { path: p.target ?? "file" }).text;
  const kept = [...new Set(flags)];
  updateProposal(cwd, p.id, { [field]: next[field], diff, base_sha256: base, flagged: kept.length > 0, flags: kept, edited: true });
  return { ok: true, flagged: kept.length > 0, flags: kept };
}

export { undoRecord };
