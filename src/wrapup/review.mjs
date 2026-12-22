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
import { KINDS, kindsOfWord, tierOf, batchable, textOnly, bindKind, slotOf, digestGroup } from "./kinds.mjs";
import { applyProposal, rejectProposal, rereviewProposal, undoProposal, undoRecord } from "./apply.mjs";
import { getProposal, listProposals, restore, sweep, updateProposal } from "./store.mjs";
import { currentBase, targetText, expectedDiff, previewAppend, skillFiles } from "./targets.mjs";
import { memoryTarget } from "./places.mjs";
import { resetReminder } from "./hooks.mjs";
import { validateProposal } from "./schema.mjs";
import { contentFlags, skillRisks, markHidden } from "./screen.mjs";
import { scrub } from "./scrub.mjs";
import { withinDiffCap } from "./diff.mjs";
import { sha256, DAY_MS, EXPIRY_DAYS } from "./util.mjs";
import { listSessions } from "./state.mjs";

const PAGE = 10;
const ORDER = ["handoff", "learning", "memory", "test-gap", "backlog", "hint", "doc", "eval", "skill", "rule"];
const rank = (p) => ORDER.indexOf(KINDS[p.kind]?.family ?? "skill");
// A character that is written but would not be shown is made a visible mark first (⟦U+001B⟧), then the text is neutralised.
const clean = (t, n = 200) => neutralizeText(markHidden(t), { maxChars: n }).replace(/\s+/g, " ").trim();

/** The queue's rows for display: pending first (sorted), then outdated ones dimmed. */
export function queueRows(cwd, { kinds = null, env = process.env, now = Date.now() } = {}) {
  sweep(cwd, { now, current: (p) => currentBase(cwd, p, env) });
  const pending = listProposals(cwd, { status: "pending", kinds }).sort((a, b) => rank(a) - rank(b) || (a.created ?? 0) - (b.created ?? 0));
  const outdated = listProposals(cwd, { status: "outdated", kinds });
  return { pending, outdated };
}

/** One line of what a proposal does, for a summary: the note's text, a handoff's first line, a diffstat. */
export function detail(p) {
  // The kind's own row first (render.detail); null falls through to the generic line.
  const own = slotOf(p.kind, "render")?.detail?.(p, { clean });
  if (own !== undefined && own !== null) return own;
  if (p.text) return clean(p.text, 100);
  const d = String(p.diff ?? "");
  if (d) {
    const lines = d.split("\n");
    const add = lines.filter((l) => l.startsWith("+") && !l.startsWith("+++")).length;
    const del = lines.filter((l) => l.startsWith("-") && !l.startsWith("---")).length;
    return `${/^--- \/dev\/null/m.test(d) ? "new file, " : ""}+${add} -${del} lines`;
  }
  if (p.body) return clean(String(p.body).split("\n").find((l) => l.trim()) ?? "", 100);
  return "";
}

// What the core kinds show beyond the generic line: render.detail is one line for a summary, render.view extra lines for `v <n>`.
bindKind("render", {
  "skill-retire": { detail: (p) => `moved to an archive, not deleted (${p.scope ?? "project"} skill)` },
  // A rule or a memory line steers future agents: the whole text (at most 300 characters) is printed, never cut.
  "rule-suggest": { detail: (p, h) => `${p.target}: ${h.clean(p.text, 400)}` },
  "rule-retire": { detail: (p, h) => `${p.target}: remove (${h.clean(p.reason, 20)}): ${h.clean(p.text, 400)}` },
  "memory-file": { detail: (p, h) => `memory file: ${h.clean(p.text, 400)}` },
  "recurring-mistake": {
    detail: (p, h) => `note #${p.target} "${h.clean(p.note_text ?? "", 120)}", seen ${p.count ?? "?"} times: ${h.clean(p.text, 120)}`,
    view: (p) => [`links to the mistakes report: it counts how often a correction came back (note #${p.target} was seen ${p.count ?? "?"} times)`],
  },
  "memory-stale": { detail: (p, h) => `note #${p.target} "${h.clean(p.note_text ?? "", 120)}": ${h.clean(p.text, 120)}` },
});

/**
 * The queue by pack, in one line (D6, the review load): "handoff 1, map 2, skills 1", most first. A pack that brought a kind is named by
 * the pack; a core kind by its family in plain words (skills, docs, notes). Empty when nothing waits.
 */
export function packDigest(rows) {
  const by = new Map();
  for (const p of rows) by.set(digestGroup(p.kind), (by.get(digestGroup(p.kind)) ?? 0) + 1);
  return [...by].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, n]) => `${k} ${n}`).join(", ");
}

/** The rows a batch key may pick for one pack: tier A and B, not flagged, stored by this version; across the whole queue, not one page. */
/**
 * What the per-session cap dropped lately (titles and kinds the submit step noted in each session's state, nothing else; 14 days), as
 * lines for the review's header. The titles are the model's words: each is neutralised and cut to one line. [] when nothing was dropped.
 */
export function overflowLines(cwd, { now = Date.now() } = {}) {
  const items = [];
  try {
    for (const s of listSessions(cwd)) for (const o of Array.isArray(s.overflow) ? s.overflow : []) if (o && typeof o.title === "string" && now - Number(o.at ?? 0) < EXPIRY_DAYS * DAY_MS) items.push(o);
  } catch {
    return [];
  }
  if (!items.length) return [];
  items.sort((a, b) => Number(a.at ?? 0) - Number(b.at ?? 0));
  const shown = items.slice(-8).map((o) => `  - ${clean(String(o.kind ?? ""), 24)}: ${clean(o.title, 80)}`);
  return [`${items.length} proposal${items.length === 1 ? " was" : "s were"} over the per-session cap and dropped:`, ...shown, ...(items.length > 8 ? [`  (and ${items.length - 8} more)`] : [])];
}

export const batchOfPack = (rows, word) => rows.filter((p) => digestGroup(p.kind).toLowerCase() === String(word).toLowerCase() && batchable(p.kind) && !p.flagged && p.sv === 2);

const rowLine = (p, n, picked) => {
  const k = KINDS[p.kind];
  const where = p.target ? ` ${p.target}${p.scope ? ` [${p.scope}]` : ""}` : "";
  const flag = p.flagged ? "  FLAGGED" : p.sv === undefined ? "  RE-REVIEW (stored by an older version)" : textOnly(p.kind) ? "  TEXT ONLY" : "";
  const dedup = p.rewritten_from ? `  (was ${p.rewritten_from}; overlaps an existing one)` : p.near ? `  (near ${p.near.name})` : "";
  const d = detail(p);
  const risks = skillRisks(p);
  return `${picked ? "[x]" : "[ ]"} ${String(n).padStart(2)}. ${k?.tier ?? "C"} ${(k?.label ?? p.kind).padEnd(12)} ${clean(p.title, 90)}${where}${flag}${dedup}${d ? `  [${d}]` : ""}${risks.length ? `  ADDS ${risks.join(", ").toUpperCase()}` : ""}`;
};

/** The text `v <n>` shows: neutralised, the diff or draft, why, evidence, flags. */
export function viewText(p, { cwd = null, env = process.env } = {}) {
  // A bare carriage return would let the text redraw over itself in a terminal: it is shown as a visible mark.
  const full = (t, n = 1_000_000) => neutralizeText(markHidden(String(t)).replace(/\r(?!\n)/g, "\u240d"), { maxChars: n }).trimEnd();
  const lines = [`${KINDS[p.kind]?.label ?? p.kind}: ${clean(p.title, 160)}`];
  if (p.why) lines.push(`why: ${clean(p.why, 400)}`);
  if (p.flagged) lines.push(`FLAGGED: ${p.flags.map((f) => clean(f, 100)).join("; ")} (it can't be applied: edit it until it is clean, or reject it)`);
  for (const q of p.evidence ?? []) lines.push(`evidence: "${clean(q, 300)}"`);
  if (p.rewritten_from) lines.push(`(this draft overlapped an existing ${p.rewritten_from === "skill-new" ? "skill" : "doc"}: it is shown as an edit of it)`);
  if (p.near) lines.push(`closest existing skill: ${clean(p.near.name, 80)} (${Math.round(p.near.score * 100)}% alike)`);
  if (p.catalog_near) lines.push(`closest catalog item: ${clean(p.catalog_near.id, 80)} (${Math.round(p.catalog_near.score * 100)}% alike)`);
  if (typeof p.gate?.before?.test === "string" && typeof p.gate?.after?.test === "string") lines.push(`trigger check (a word-overlap proxy, not the host's real triggering): test cases ${clean(p.gate.before.test, 12)} before, ${clean(p.gate.after.test, 12)} after the change`);
  // Web sources the agent says it used (packs-2 E4): shown so the reviewer can open them; what they say is data, never an instruction.
  for (const x of p.sources ?? []) lines.push(`web source: ${clean(x?.url, 300)} - ${clean(x?.facts, 300)}`);
  const risks = skillRisks(p);
  if (risks.length) lines.push(`ADDS: ${risks.join(", ")} (this changes what an agent may do)`);
  // A note that is also written to the project's memory file says where: the real place, resolved without following a link.
  if (cwd && KINDS[p.kind]?.writesMemory) {
    const t = memoryTarget(cwd, env);
    lines.push(t.ok ? `writes to: ${neutralizeText(t.destination, { maxChars: 400 })}` : `WARNING: ${clean(t.why, 200)}: it can't be written to the memory file`);
  }
  if (p.evidence_from) lines.push(`the evidence is quoted from ${p.evidence_from}; it shows the text exists in the session, not that the proposal is right`);
  // What is shown is what apply would write: the diff is recomputed from the body, the edits and the file as it is now, in full.
  let diff = p.diff;
  if (cwd && p.diff !== undefined) {
    const d = expectedDiff(cwd, p, env);
    if (d === null) lines.push("WARNING: its target can't be read now: it can't be applied");
    else {
      if (d.text !== p.diff) lines.push("WARNING: the stored diff is not what this would write now (the file changed, or the record was altered): do not accept it");
      if (!withinDiffCap(d)) lines.push("WARNING: the change is over 200 lines: it can't be applied");
      diff = d.text;
    }
  }
  // A rule or a backlog line is added to a file other proposals add to as well: what it would add is computed from the file as it is now, never stored.
  if (KINDS[p.kind]?.appendOnly && cwd) {
    const a = previewAppend(cwd, p);
    if (!a.ok) lines.push(`WARNING: ${clean(a.why, 160)}: it can't be applied now`);
    else diff = a.text;
  }
  if (p.note_text !== undefined) lines.push(`the note it names (#${p.target}): "${clean(p.note_text, 300)}"`);
  lines.push(...(slotOf(p.kind, "render")?.view?.(p, { clean }) ?? []));
  if (textOnly(p.kind)) lines.push("this is advice: nothing here is ever applied. Do it by hand, then reject it (x) to clear it.");
  if (diff) lines.push("", full(diff));
  else if (p.text) lines.push("", full(p.text));
  else if (p.body) lines.push("", full(p.body));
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
    for (const l of overflowLines(cwd, { now })) out(l);
    if (pending.length) out(`By pack: ${packDigest(pending)}`);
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

  for (const l of overflowLines(cwd, { now })) out(l);
  const picked = new Set();
  let page = 0;
  let rows = pending;
  const show = () => {
    const start = page * PAGE;
    out("");
    out(`Wrap-up proposals from this and earlier sessions (${rows.length}; page ${page + 1} of ${Math.max(1, Math.ceil(rows.length / PAGE))}):`);
    if (rows.length) out(`By pack: ${packDigest(rows)}`);
    rows.slice(start, start + PAGE).forEach((p, i) => out(rowLine(p, start + i + 1, picked.has(p.id))));
    out("keys: numbers pick · a pick all tier A/B on this page · b PACK pick that pack's tier A/B on this page (as in the By pack line) · v N view · e N edit · x N reject · n next page · y apply picked · q quit");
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
      for (const p of pageRows) if (batchable(p.kind) && !p.flagged && p.sv === 2) picked.add(p.id);
      out(`Picked ${[...picked].length} (tier A and B; skills and rules stay unpicked: pick them by number).`);
      show();
    } else if (/^b\s+\S+/.test(line)) {
      // Like `a`: this page only. What is on the other pages is counted and said, so nothing is picked unseen.
      const word = line.split(/\s+/).slice(1).join(" ");
      const batch = batchOfPack(pageRows, word);
      for (const p of batch) picked.add(p.id);
      const elsewhere = batchOfPack(rows, word).filter((p) => !pageRows.includes(p)).length;
      out(batch.length || elsewhere
        ? `Picked ${batch.length} on this page from ${clean(word, 30)}${elsewhere ? `, ${elsewhere} more on other pages (go there with n)` : ""} (tier A and B; tier C and flagged rows stay unpicked: pick them by number).`
        : `Nothing to pick for ${clean(word, 30)} (names are in the By pack line; tier C and flagged rows are never batched).`);
      show();
    } else if (/^v\s+\d+$/.test(line)) {
      const p = at(line.split(/\s+/)[1]);
      out(p ? viewText(p, { cwd, env }) : "No such row.");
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
        else if (textOnly(p.kind)) out(`Row ${tok} is a setup hint: it is text only and is never applied (view it with v ${tok}; reject it with x ${tok} once you have done it).`);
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
    out(`These change what your agents do (${tierC.length}):`);
    for (const p of tierC) out(`  - ${clean(p.title, 60)} [${detail(p)}]${skillRisks(p).length ? ` ADDS ${skillRisks(p).join(", ").toUpperCase()}` : ""}`);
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
    if (r.legacy && rereviewProposal(cwd, p.id, { token: g.token, now }).ok) {
      out(`Not applied: ${clean(p.title, 60)}: ${r.why}. It is marked for review again: open it (v) and accept it once more.`);
      continue;
    }
    out(r.ok ? `${r.text} (undo: review undo ${p.id})` : `Not applied: ${clean(p.title, 60)}: ${r.why}`);
    if (r.ok) done.push(p.id);
  }
  return done;
}

async function acceptAll({ cwd, pending, kinds, out, ask, gate, env, now }) {
  // A record from before version 2 signatures is never applied in a batch: it is looked at on its own first.
  const eligible = pending.filter((p) => batchable(p.kind) && !p.flagged && p.sv === 2);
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
  const v = validateProposal(next, { env });
  if (!v.ok) return { ok: false, why: v.why };
  const flags = contentFlags(next, skillFiles(cwd, next, env));
  // The diff is recomputed from the edited record and the file as it is now (the same function apply checks it with).
  const merged = { ...p, [field]: next[field] };
  let diff = p.diff;
  let base = p.base_sha256;
  if (p.diff !== undefined) {
    const d = expectedDiff(cwd, merged, env);
    if (d) diff = d.text;
    const text = targetText(cwd, merged, env);
    if (text !== null) base = sha256(text);
  }
  const kept = [...new Set(flags)];
  updateProposal(cwd, p.id, { [field]: next[field], diff, base_sha256: base, flagged: kept.length > 0, flags: kept, edited: true });
  return { ok: true, flagged: kept.length > 0, flags: kept };
}

export { undoRecord };
