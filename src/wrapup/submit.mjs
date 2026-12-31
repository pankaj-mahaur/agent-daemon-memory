// The submit step (13 §3 step 4, §5.4, §7): takes the model's JSON and decides, in code,
// what is stored. For each proposal: validate the shape; drop what holds a secret; scrub
// secrets and personal content; screen for injection (a hit is stored FLAGGED, never batch
// chosen, never applied); check that its evidence is a literal substring of what the brief
// showed (a quote not found flags it); dedup against the skills and docs on disk (a draft
// at 70% or more is rewritten into an update, an earlier rejection is not proposed again);
// resolve the target path against the allowlist; hash the target; store PENDING.
//
// This module can write pending proposals and nothing else: it imports no apply code, no
// review service and no model client.

import fs from "node:fs";
import path from "node:path";
import { contentFlags, texts } from "./screen.mjs";
import { historyHashKey, keyedHash } from "../memory/proposal-tables.mjs";
import { KINDS, STAMPS, bindKind, slotOf, augmentsFor, augmentEntriesFor, frozenCopy, countClass, tierRank } from "./kinds.mjs";
import { parseAnswer, validateProposal, LIMITS } from "./schema.mjs";
import { scrub, holdsSecret, holdsAnySecret } from "./scrub.mjs";
import { applyEdits, unifiedDiff, withinDiffCap } from "./diff.mjs";
import { closestSkill, inventory, parseSkill, NEAR_AT, classifyOverlap } from "./skills.mjs";
import { hooksOf } from "../packs/registry.mjs";
import { matchingDoc, resolveDocTarget } from "./docs.mjs";
import { skillFiles } from "./targets.mjs";
import { addProposal, proposalSignature, duplicateOfPending, flaggedPendingCount, isRejected, listProposals, supersedeOlder, unflaggedPendingCount } from "./store.mjs";
import { readConfig, kindEnabled, excluded, effectiveMode, backlogFor } from "./config.mjs";
import { openContext, planRetire, planRule, skillsLeaningOn } from "./instr.mjs";
import { backlogLine, evalText, memoryTarget, resolveBacklog, resolveEval, resolveRetire, retireDiff } from "./places.mjs";
import { knownNote, notesById } from "./notes.mjs";
import { planMemoryAppend } from "../digest/proposals.mjs";
import { PRODUCT, command } from "../product.mjs";
import { newestBrief, readBrief } from "./brief.mjs";
import { readPending, readSession, recordPass, updateSession } from "./state.mjs";
import { MAX_FLAGGED, MAX_NONLEARNING_PER_SESSION, MAX_PENDING, MAX_PER_SESSION, MAX_BODY, normText, readExact, sha256 } from "./util.mjs";

const norm = (s) => String(s ?? "").replace(/⏎/g, " ").replace(/\s+/g, " ").trim().toLowerCase();

/** The identity a rejection and a repeat are keyed by (13 §5.4 step 5). null: never blocked (a handoff). */
export function proposalKey(p) {
  let raw;
  const keyBy = KINDS[p.kind]?.keyBy;
  if (keyBy === "new") raw = `new|${p.target}`;
  // A rejected retire, stale mark or eval case is rejected whatever title the next draft gives it; a rule or a line
  // added to a shared file is told apart by its text (many of them name the same file).
  else if (keyBy === "target") raw = `${p.kind}|${p.target}`;
  else if (p.text && KINDS[p.kind]?.noSupersede) raw = `${p.kind}|${normText(p.text)}`;
  else if (p.target) raw = `${p.kind}|${p.target}|${normText(p.title)}`;
  else if (p.text) raw = `${p.kind}|${normText(p.text)}`;
  else return null;
  return keyedHash(historyHashKey(), raw);
}

/** Test seams (node --test only): `afterSave(n)` runs after each stored record and may throw; `queueHandoffs` keeps a handoff in the queue, for the apply engine's tests. */
export const submitHooks = { afterSave: null, queueHandoffs: false };

/** A quote shorter than this proves nothing (a few common words appear in any session). */
export const MIN_QUOTE = 15;

function scrubFields(p) {
  const kinds = new Set();
  let personal = 0;
  const s = (v, max) => {
    const r = scrub(v, { max });
    r.secrets.forEach((k) => kinds.add(k));
    personal += r.personal;
    return r.text;
  };
  const out = { ...p, title: s(p.title, LIMITS.title), why: s(p.why, LIMITS.why), evidence: (p.evidence ?? []).map((q) => s(q, LIMITS.quote)) };
  if (p.body !== undefined) out.body = s(p.body, MAX_BODY);
  for (const f of ["input", "expected"]) if (p[f] !== undefined) out[f] = s(p[f], LIMITS.evalText);
  if (p.text !== undefined) out.text = s(p.text, LIMITS.text);
  if (p.append !== undefined) out.append = s(p.append, MAX_BODY);
  if (p.edits) out.edits = p.edits.map((e) => ({ old: e.old, new: s(e.new, LIMITS.editText) }));
  // (a source's url is left as it is: the secret screen above and below judges it whole; its facts are scrubbed like any text)
  if (p.sources) out.sources = p.sources.map((x) => ({ url: x.url, facts: s(x.facts, LIMITS.sourceFacts) }));
  return { p: out, secrets: [...kinds], personal };
}

// Text only when the file is valid UTF-8 that writes back unchanged; null otherwise (it is then "can't be read": left alone).
const read = (file) => readExact(file).text ?? null;

/**
 * Store what is valid. `answer`: the model's JSON (object or text).
 * @returns {Promise<{ok:boolean, saved:object[], skipped:{why:string, title?:string}[], line:string, session?:string}>}
 */
export async function submit({ cwd, answer, briefId = null, host = "unknown", env = process.env, now = Date.now() }) {
  const parsed = parseAnswer(answer);
  if (!parsed.ok) return fail(`the answer was ${parsed.why}`);
  const raw = Array.isArray(parsed.value.proposals) ? parsed.value.proposals : null;
  if (!raw) return fail("no proposals list in the answer");
  const brief = readBrief(cwd, briefId ?? parsed.value.brief_id) ?? newestBrief(cwd);
  if (!brief) return fail("no brief to check against: call wrapup_brief first");
  const corpus = norm(brief.corpus);
  const userCorpus = norm(brief.user_corpus ?? "");
  const cfg = readConfig({ env });
  const session = brief.session;
  const state = readSession(cwd, session);
  // Switched off (the setting or AD_WRAPUP=off) means nothing is stored either, unless the user ran the command themselves.
  if (effectiveMode({ env }) === "off" && state?.status !== "typed") return fail("wrap-up is switched off");
  // A submit answers an open brief of this session: one brief, one answer (a malformed answer leaves it open to retry).
  if (!state || state.brief_open !== brief.id) return fail("no open brief for this session: call wrapup_brief first");
  const sessionRoom = (st) => MAX_PER_SESSION - (st?.submitted ?? 0);
  if (sessionRoom(state) <= 0) return fail(`this session already has ${MAX_PER_SESSION} proposals saved`);

  const saved = [];
  let handedOver = 0; // handoffs that went straight into the next session's handoff
  const skipped = [];
  const skip = (why, title) => skipped.push({ why, ...(title ? { title: String(title).slice(0, 60) } : {}) });
  // The 30 count the proposals that screened clean; the flagged ones wait apart, capped at MAX_FLAGGED (junk can't block real wrap-ups).
  const pending = unflaggedPendingCount(cwd);
  const flaggedWaiting = flaggedPendingCount(cwd);
  if (raw.length > LIMITS.hardProposals) skip(`more than ${LIMITS.hardProposals} proposals: only the first ${MAX_PER_SESSION} are considered`);

  // D6: at most MAX_NONLEARNING_PER_SESSION proposals of a kind that is not a learning or a recurring mistake per run (the user's own typed
  // run has an allowance of its own, so an automatic pass cannot use it up). Counted from the session's own counter in its state, not from
  // the stored proposals, so clearing old records gives nothing back. Two passes: every proposal is first checked on its own (invalid,
  // a secret, excluded, rejected before, already waiting ...), then, among the survivors, the best by tier are kept up to the allowance
  // (a flagged one after the clean ones, a tie by the order the model gave); the rest are dropped, and their titles and kinds go in the
  // session's overflow list for the review to show.
  const runKey = state?.status === "typed" ? "typed" : "auto";
  const otherSaved = () => saved.filter((r) => countClass(r.kind) === "other").length;
  const overCapReason = `over the ${MAX_NONLEARNING_PER_SESSION} non-learning proposals per session (learnings and recurring mistakes do not count; the lowest-risk are kept, and the order breaks ties within a tier)`;
  const overflow = [];
  const leftOut = []; // the same proposals whole, for a kind's own overflowHint
  const noteOverflow = (p) => (leftOut.push(p), overflow.push({ title: String(p?.title ?? "").replace(/\s+/g, " ").slice(0, 120), kind: String(p?.kind ?? "").slice(0, 40) }));

  const inv = inventory(cwd, { env });
  // The notes a proposal names (a recurring mistake, a stale note) are looked up once, in this project's own store.
  const named = raw.slice(0, LIMITS.hardProposals).filter((i) => KINDS[i?.kind]?.refTarget).map((i) => String(i.target ?? "").replace(/^#/, ""));
  // The brief is closed BEFORE the first await: a second submit on the same brief, started while this one waits for the store, finds no open
  // brief, so two answers can never each take the session's allowance. (Nothing above this line can fail after the brief is read.)
  const touch = !readPending(cwd, session); // a session that has ended is worked on from another one: it is not the one in use
  if (session) updateSession(cwd, session, (st) => ({ ...st, brief_open: null }), { touch });
  const notes = named.length ? await notesById(cwd, named) : new Map();

  // Pass 1: each proposal on its own.
  const survivors = [];
  let packsOff; // read once, only if a pack's kind turns up
  for (const item of raw.slice(0, LIMITS.hardProposals)) {
    const v = validateProposal(item, { env });
    if (!v.ok) {
      skip(v.why, item?.title);
      continue;
    }
    let p = v.p;
    if (!kindEnabled(p.kind, cfg)) {
      skip(`${p.kind} is switched off`, p.title);
      continue;
    }
    // A kind a pack brought (the handoff pack's notes) is the pack's: with the packs off it is not stored, since nothing could apply it.
    if (KINDS[p.kind]?.pack) {
      packsOff ??= (await import("../packs/settings.mjs")).packSetting("packs.enabled", { env }) === "off";
      if (packsOff) {
        skip(`${p.kind} needs the ${KINDS[p.kind].pack} pack (packs.enabled=off)`, p.title);
        continue;
      }
    }
    // A secret the model reproduced is dropped, not stored (a lower-confidence one is redacted below).
    if (texts(p).some(holdsSecret)) {
      skip("holds a secret", p.title);
      continue;
    }
    const sc = scrubFields(p);
    p = sc.p;
    if (texts(p).some(holdsAnySecret)) {
      skip("still holds a secret after scrubbing", p.title);
      continue;
    }
    // Evidence: literal substrings of what the brief showed. Not found: flagged, never dropped silently.
    const flags = contentFlags(p);
    const needsEvidence = KINDS[p.kind].evidence !== false;
    // Evidence only proves the quoted text exists in what the brief showed; it does not prove the proposal is right.
    const quotes = p.evidence.filter((q) => q.length >= MIN_QUOTE);
    const missing = quotes.filter((q) => !corpus.includes(norm(q)));
    if (needsEvidence) {
      if (!quotes.length) flags.push(`no evidence quoted (a quote needs ${MIN_QUOTE} characters or more)`);
      else if (missing.length) flags.push("evidence not found in the session");
      else if (quotes.length < p.evidence.length) flags.push("an evidence quote is too short to count");
    }
    // "Your typed turns" only when EVERY quote is one: a quote from the assistant's text or the diff proves nothing about what you asked for.
    p.evidence_from = quotes.length && !missing.length ? (quotes.every((q) => userCorpus.includes(norm(q))) ? "your typed turns" : "the assistant's text or the diff") : null;
    // What steers future agents (a skill, a rule, a memory line) must rest on what the user typed.
    if (needsEvidence && KINDS[p.kind].steers && p.evidence_from && p.evidence_from !== "your typed turns") flags.push("not all its evidence is from your own typed turns (it steers future agents)");

    const resolved = resolveTarget({ cwd, p, inv, env, cfg, notes, host, batch: survivors.map((x) => x.p) }); // (`batch`: the earlier survivors of this submit, for a pack's per-session cap)
    if (!resolved.ok) {
      skip(resolved.why, p.title);
      continue;
    }
    // A draft turned into a kind that asks for no quotes (an adoption) is judged on what it now holds, not on the draft.
    if (resolved.p.kind !== p.kind && KINDS[resolved.p.kind]?.evidence === false) flags.splice(0, flags.length, ...contentFlags(resolved.p));
    p = resolved.p;
    flags.push(...(resolved.flags ?? []));
    // A change to an existing skill is judged on the file it would leave too (a power no single edit shows): its flags join the proposal's.
    for (const f of contentFlags(p, skillFiles(cwd, p, env))) if (!flags.includes(f)) flags.push(f);
    if (p.target && p.kind !== "learning" && !KINDS[p.kind].refTarget && excluded(p.target, cfg)) {
      skip("the path is excluded", p.title);
      continue;
    }
    const key = proposalKey(p);
    if (key && isRejected(cwd, key)) {
      skip("rejected before", p.title);
      continue;
    }
    if (duplicateOfPending(cwd, p) || survivors.some((x) => proposalSignature(x.p) === proposalSignature(p))) {
      skip("already waiting", p.title);
      continue;
    }
    // A lesson the store has already (the prompt that taught it saved it) is not stored twice, nor one the user removed.
    const known = NOTE_KINDS.includes(p.kind) ? await knownNote(cwd, noteText(p)) : null;
    if (known) {
      skip(known, p.title);
      continue;
    }
    survivors.push({ p, key, flags, sc, i: survivors.length });
  }

  // The counters are read again here, after every await and just before anything is written.
  const fresh = (session ? readSession(cwd, session) : null) ?? state;
  const allowance = Math.max(0, MAX_NONLEARNING_PER_SESSION - (Number(fresh?.submittedOther?.[runKey]) || 0));
  const roomNow = sessionRoom(fresh);
  // Pass 2: the best of the survivors by tier (flagged after clean, ties by order), up to the allowance.
  const others = survivors.filter((x) => countClass(x.p.kind) === "other");
  const keep = others.length > allowance ? new Set([...others].sort((a, b) => (a.flags.length > 0) - (b.flags.length > 0) || tierRank(a.p.kind) - tierRank(b.p.kind) || a.i - b.i).slice(0, allowance)) : null;
  try {
    for (const x of survivors) {
      const { p, key, flags, sc } = x;
      if (saved.length >= roomNow) {
        skip(`over the ${MAX_PER_SESSION}-per-session cap`, p.title);
        continue;
      }
      if (countClass(p.kind) === "other" && keep && !keep.has(x)) {
        skip(overCapReason, p.title);
        noteOverflow(p);
        continue;
      }
      // (an earlier proposal of this same answer may have been stored since pass 1)
      if (duplicateOfPending(cwd, p)) {
        skip("already waiting", p.title);
        continue;
      }
      // A clean learning is a note, not a draft: recalled in this project at once, tagged unreviewed (memory/trust.mjs).
      if (!flags.length && NOTE_KINDS.includes(p.kind)) {
        const note = await saveNote({ cwd, p, now });
        if (note.ok) saved.push({ ...p, id: null, note: note.id, session, flagged: false, status: "noted" });
        else skip(note.why, p.title);
        continue;
      }
      if (flags.length > 0 ? flaggedWaiting + saved.filter((r) => r.flagged).length >= MAX_FLAGGED : pending + saved.filter((r) => !r.flagged && r.note === undefined).length >= MAX_PENDING) {
        skip(flags.length > 0 ? `${MAX_FLAGGED} flagged proposals already wait: reject some first` : "the review queue is full", p.title);
        continue;
      }
      // A handoff is for the next session, so it does not wait in the queue: its notes join the handoff now, marked as not reviewed. A flagged
      // one, and one with no draft to join (no git repository), waits here like any other proposal.
      if (p.kind === "handoff" && !flags.length && !(process.env.NODE_TEST_CONTEXT && submitHooks.queueHandoffs)) {
        const [{ attachNotes }, { notesOfProposal }] = await Promise.all([import("../packs/handoff/notes.mjs"), import("../packs/handoff/kind.mjs")]);
        if ((await attachNotes({ cwd, notes: notesOfProposal(p).notes, session, host, env, now })).ok) {
          handedOver++;
          continue;
        }
      }
      const rec = addProposal(cwd, { ...p, key, session, brief_id: brief.id, host, flagged: flags.length > 0, flags, redactions: { secrets: sc.secrets, personal: sc.personal } }, { now });
      saved.push(rec); // counted first: whatever fails after this, the record exists and the counters below include it
      supersedeOlder(cwd, rec);
      if (process.env.NODE_TEST_CONTEXT) submitHooks.afterSave?.(saved.length); // a test seam: a failure here must still be counted
    }
  } finally {
    // Always counted, with what was stored so far: a throw partway through (a write, the supersede step) must not hand the next brief a full allowance.
    if (session) {
      recordPass(cwd, { session, proposed: saved.length, kind: state?.status === "typed" ? "typed" : "auto", at: now });
      updateSession(cwd, session, (s) => ({
        ...s,
        submitted: (s.submitted ?? 0) + saved.length,
        submittedOther: { ...(s.submittedOther ?? {}), [runKey]: (Number(s.submittedOther?.[runKey]) || 0) + otherSaved() },
        // titles and kinds only, never proposals: what the cap dropped, for the review to name (at most 20 are kept)
        ...(overflow.length ? { overflow: [...(s.overflow ?? []), ...overflow.map((o) => ({ ...o, at: now }))].slice(-20) } : {}),
        brief_open: null,
      }), { touch });
    }
  }
  const by = {};
  for (const r of saved) by[KINDS[r.kind].label] = (by[KINDS[r.kind].label] ?? 0) + 1;
  const parts = Object.entries(by).map(([k, n]) => `${n} ${k}`);
  const why = {};
  for (const s of skipped) why[s.why] = (why[s.why] ?? 0) + 1;
  const flagged = saved.filter((r) => r.flagged).length;
  const noted = saved.filter((r) => r.note !== undefined).length;
  const drafts = saved.length - noted;
  const apply = drafts ? `The draft${drafts > 1 ? "s change" : " changes"} no file until the user applies ${drafts > 1 ? "them" : "it"} with \`${command("review --wrapup")}\` in their own terminal.` : "Nothing more to do.";
  // What a kind says about its own left-out or turned proposals (the terminal command for them).
  const hints = [
    ...[...new Set(leftOut.map((p) => p.kind))].flatMap((k) => KINDS[k]?.overflowHint?.(leftOut.filter((p) => p.kind === k)) ?? []),
    ...saved.flatMap((r) => (r.hint ? [r.hint] : [])),
  ];
  const line = saved.length
    ? `wrapup_submit: saved ${saved.length} (${parts.join(", ")})${flagged ? `, ${flagged} flagged` : ""}${skipped.length ? `; dropped ${skipped.length}: ${Object.entries(why).map(([k, n]) => `${k}${n > 1 ? ` x${n}` : ""}`).join("; ")}` : ""}. ${noted ? "The notes are in use in this project, marked unreviewed. " : ""}${apply}`
    : `wrapup_submit: nothing stored${skipped.length ? ` (${Object.entries(why).map(([k, n]) => `${k}${n > 1 ? ` x${n}` : ""}`).join("; ")})` : ""}.`;
  const handoffLine = handedOver ? "The handoff notes are saved for the next session (marked as not reviewed)." : null;
  return { ok: true, saved, skipped, handedOver, line: [line, handoffLine, ...hints].filter(Boolean).join(" "), session };

  function fail(why) {
    return { ok: false, saved: [], skipped: [], line: `wrapup_submit: ${why}.` };
  }
}

// The kinds that are plain notes. The others change a file or a skill, or retire a note: they stay drafts.
const NOTE_KINDS = Object.freeze(["learning", "recurring-mistake"]);

/** The text a note kind is stored under. */
const noteText = (p) => (p.kind === "recurring-mistake" ? `${p.text} (a recurring mistake: seen ${p.count} times)` : p.text);

/** Write a clean learning to this project's memory as the agent's own, unreviewed note. → { ok, id } | { ok: false, why } */
async function saveNote({ cwd, p, now }) {
  const ep = await import("../memory/episodic.mjs");
  const { projectIdOf } = await import("../memory/projects.mjs");
  const root = path.resolve(cwd);
  const slug = ep.projectSlug(root);
  const store = await ep.db().catch(() => null);
  if (!store) return { ok: false, why: "the memory store can't be opened" };
  if ((await import("../memory/safety.mjs")).slugCollides(store, slug, root)) return { ok: false, why: "this folder shares its memory with another folder" };
  const recurring = p.kind === "recurring-mistake";
  const id = await ep.insertLearning({
    projectSlug: slug,
    projectPath: root,
    projectId: projectIdOf(root),
    category: recurring ? "gotcha" : p.type ?? "pattern",
    text: noteText(p),
    evidence: p.evidence?.[0] ?? null,
    confidence: p.confidence ?? 0.6,
    tags: recurring ? ["wrapup", "recurring-mistake"] : ["wrapup"],
    origin: "agent",
    provenance: "agent",
    captureRef: `wrapup:${now}`,
  });
  return id == null ? { ok: false, why: "already known, or removed by the user before" } : { ok: true, id: Number(id) };
}

const RESOLVERS = {
  "skill-retire": ({ p, inv, cwd, env }) => {
    const hit = inv.find((s) => s.name === p.target);
    if (!hit) return { ok: false, why: `no skill named ${p.target}` };
    if (p.target.startsWith(PRODUCT.package)) return { ok: false, why: "this product's own skills are never retired by a proposal" };
    const r = resolveRetire(cwd, hit.name, hit.scope, env);
    if (!r.ok) return { ok: false, why: r.why };
    return { ok: true, p: { ...p, scope: hit.scope, base_sha256: r.tree, diff: retireDiff(r).text } };
  },
  "rule-suggest": ({ p, cwd }) => {
    const plan = planRule(cwd, p);
    if (!plan.ok) return { ok: false, why: plan.why };
    if (plan.allSame) return { ok: false, why: "that rule is already there" };
    if (!withinDiffCap(plan.diff)) return { ok: false, why: "the change is over 200 lines" };
    return { ok: true, p: { ...p, base_sha256: null } };
  },
  "rule-retire": ({ p, cwd, inv }) => {
    const plan = planRetire(cwd, p);
    if (!plan.ok) return { ok: false, why: plan.why };
    if (!withinDiffCap(plan.diff)) return { ok: false, why: "the change is over 200 lines" };
    const on = skillsLeaningOn(inv, p.text);
    const flags = on.length ? [`a skill depends on this rule: ${on.slice(0, 3).join(", ")}${on.length > 3 ? ` and ${on.length - 3} more` : ""}`] : [];
    return { ok: true, p: { ...p, base_sha256: null }, flags };
  },
  "memory-file": ({ p, cwd, env }) => {
    const t = memoryTarget(cwd, env);
    if (!t.ok) return { ok: false, why: t.why };
    const add = planMemoryAppend(read(t.file) ?? "", [{ learning: { type: p.type ?? "decision", text: p.text, confidence: p.confidence ?? 0.6, evidence_quote: null, tags: [] } }], null, new Date(0).toISOString());
    if (!add || !/^- \*\*/m.test(add)) return { ok: false, why: "that is already in the memory file" };
    return { ok: true, p: { ...p, base_sha256: null } };
  },
  "recurring-mistake": resolveNamedNote,
  "memory-stale": resolveNamedNote,
  "backlog-item": ({ p, cwd, cfg }) => {
    const chosen = backlogFor(cwd, cfg);
    if (!chosen) return { ok: false, why: "no backlog file is chosen for this project (the user chooses one with config wrapup backlog <path>)" };
    const r = resolveBacklog(cwd, chosen);
    if (!r.ok) return { ok: false, why: `the chosen backlog can't be used: ${r.why}` };
    if (r.exists && read(r.abs) === null) return { ok: false, why: "the chosen backlog isn't valid UTF-8 text: left alone" };
    if (r.exists && openContext(read(r.abs))) return { ok: false, why: `the backlog ends ${openContext(read(r.abs)).replace(" at that place", "")}: a line added there would not be an item` };
    if (r.exists && (read(r.abs) ?? "").split(/\r?\n/).some((l) => l.trim() === backlogLine({ text: p.text }).trim())) return { ok: false, why: "already in the backlog" };
    return { ok: true, p: { ...p, target: r.rel, base_sha256: null } };
  },
  "eval-case": ({ p, cwd, cfg }) => {
    const r = resolveEval(cwd, p.target);
    if (!r.ok) return { ok: false, why: r.why };
    if (excluded(r.rel, cfg)) return { ok: false, why: "the path is excluded" };
    const diff = unifiedDiff(null, evalText(p), { path: r.rel });
    if (!withinDiffCap(diff)) return { ok: false, why: "the case is over 200 lines" };
    return { ok: true, p: { ...p, base_sha256: null, diff: diff.text } };
  },
  "skill-new": (ctx) => {
    const { p, inv, cwd, env } = ctx;
    const sk = parseSkill(p.body);
    if (!sk.hasFrontMatter || sk.name !== p.target) return { ok: false, why: "a new skill's front matter must name it (name: <target>)" };
    if (!sk.description || sk.description.length > 1024) return { ok: false, why: "a new skill needs a description of at most 1024 characters" };
    const same = inv.find((s) => s.name === p.target);
    const near = closestSkill({ description: sk.description, body: sk.body }, inv);
    // A pack may also say the draft's trigger phrases already fire an existing skill (a dedupe check: the evolve pack's): then it is an edit of that skill too.
    const byTrigger = !same && !(near && near.verdict === "update") ? triggerDuplicate({ cwd, env, p, inv }) : null;
    const hit = same ?? (near && near.verdict === "update" ? near.skill : null) ?? byTrigger?.skill ?? null;
    if (hit) {
      // 70% or more (or the same name): the draft becomes an update of that skill, origin kept.
      const text = read(hit.file);
      if (text === null) return { ok: false, why: "the skill it overlaps can't be read" };
      const append = `## Added from a session\n\n${sk.body.trim().slice(0, 1500)}`;
      const r = applyEdits(text, { append });
      if (!r.ok) return { ok: false, why: r.why };
      const diff = unifiedDiff(text, r.text, { path: `${hit.name}/SKILL.md` });
      if (!withinDiffCap(diff)) return { ok: false, why: "the diff is over 200 lines" };
      const { body: _drop, ...rest } = p;
      return { ok: true, p: { ...rest, kind: "skill-update", target: hit.name, scope: hit.scope, edits: [], append, base_sha256: sha256(text), rewritten_from: "skill-new", overlap: same ? 1 : near && near.verdict === "update" ? Math.round(near.score * 100) / 100 : Math.round(byTrigger.fired / byTrigger.of * 100) / 100, ...(byTrigger ? { dedupe_by: "trigger" } : {}), diff: diff.text } };
    }
    // No installed skill takes it. A reviewed catalog item that says the same may: adopt that rather than keep a copy of it.
    const offer = closestOffered({ name: sk.name, description: sk.description, body: sk.body }, { env });
    const verdict = offer ? classifyOverlap(offer.score) : "new";
    const turned = verdict === "update" ? adoptInstead(ctx, offer) : null;
    if (turned) return turned;
    const diff = unifiedDiff(null, p.body, { path: `${p.target}/SKILL.md` });
    if (!withinDiffCap(diff)) return { ok: false, why: "the draft is over 200 lines" };
    const note = verdict === "new" ? {} : { catalog_near: { id: offer.id, score: Math.round(offer.score * 100) / 100 } };
    return { ok: true, p: { ...p, base_sha256: null, ...(near && near.score >= NEAR_AT ? { near: { name: near.skill.name, score: Math.round(near.score * 100) / 100 } } : {}), ...note, diff: diff.text } };
  },
  "skill-update": resolveSkillEdit,
  "skill-lesson": resolveSkillEdit,
  "doc-new": ({ cwd, p }) => {
    const match = matchingDoc(cwd, p.target, p.title);
    if (match) {
      const t = resolveDocTarget(cwd, match, { create: false });
      if (!t.ok) return { ok: false, why: t.why };
      const text = read(t.abs);
      if (text === null) return { ok: false, why: "the doc it repeats can't be read" };
      const r = applyEdits(text, { append: p.body });
      if (!r.ok) return { ok: false, why: r.why };
      const diff = unifiedDiff(text, r.text, { path: t.rel });
      if (!withinDiffCap(diff)) return { ok: false, why: "the diff is over 200 lines" };
      const { body: _drop, ...rest } = p;
      return { ok: true, p: { ...rest, kind: "doc-update", target: t.rel, edits: [], append: p.body, base_sha256: sha256(text), rewritten_from: "doc-new", diff: diff.text } };
    }
    const t = resolveDocTarget(cwd, p.target, { create: true });
    if (!t.ok) return { ok: false, why: t.why };
    const diff = unifiedDiff(null, p.body, { path: t.rel });
    if (!withinDiffCap(diff)) return { ok: false, why: "the new doc is over 200 lines" };
    return { ok: true, p: { ...p, target: t.rel, base_sha256: null, diff: diff.text } };
  },
  "doc-update": resolveDocEdit,
};

/**
 * The closest item a pack offers for a draft that no installed skill takes: { id, version, score, kind, hint }, or null.
 * The catalog pack answers from its data, in bounded time; a check that throws says nothing.
 */
function closestOffered(draft, { env = process.env } = {}) {
  for (const run of hooksOf("draftOverlap")) {
    try {
      const hit = run(draft, { env });
      if (hit && typeof hit.id === "string" && typeof hit.score === "number") return hit;
    } catch {
      // the draft stays as it is
    }
  }
  return null;
}

/**
 * A new-skill draft as a proposal to adopt the item it repeats: the item, the draft's name and reason, and nothing else
 * of the draft. null when that kind is off, or the item can't be adopted here: the draft then stays a new skill.
 */
function adoptInstead(ctx, offer) {
  const { p, env, cfg } = ctx;
  if (!KINDS[offer.kind] || !kindEnabled(offer.kind, cfg)) return null;
  const v = validateProposal({ kind: offer.kind, title: `Adopt ${offer.id} from the catalog`, why: p.why.slice(0, 240).trim(), confidence: p.confidence, id: offer.id, version: offer.version, scope: p.scope ?? "project", as: p.target, evidence: [] }, { env });
  if (!v.ok) return null;
  const r = slotOf(offer.kind, "resolve")({ ...ctx, p: v.p });
  if (!r.ok) return null;
  // Said no to, or already waiting: the user's own draft must not be dropped along with it.
  const key = proposalKey(r.p);
  const waiting = [...(ctx.batch ?? []), ...listProposals(ctx.cwd, { status: "pending" })];
  if (isRejected(ctx.cwd, key) || waiting.some((x) => proposalKey(x) === key)) return null;
  return { ok: true, p: { ...r.p, adopted_from: p.kind, overlap: Math.round(offer.score * 100) / 100, ...(offer.hint ? { hint: offer.hint } : {}) } };
}

function resolveNamedNote({ p, notes }) {
  const kind = p.kind;
    const n = notes.get(Number(p.target));
    if (!n) return { ok: false, why: `no accepted note #${p.target} in this project` };
    if (kind === "recurring-mistake") {
      if (n.count < 2) return { ok: false, why: `note #${n.id} hasn't been seen again: it is no recurring mistake` };
      return { ok: true, p: { ...p, count: n.count, note_text: n.text.slice(0, 300), base_sha256: n.sha } };
    }
    return { ok: true, p: { ...p, note_text: n.text.slice(0, 300), base_sha256: n.sha } };
}

function resolveSkillEdit({ p, inv }) {
  const kind = p.kind;
    const hit = inv.find((s) => s.name === p.target);
    if (!hit) return { ok: false, why: `no skill named ${p.target}` };
    const text = read(hit.file);
    if (text === null) return { ok: false, why: "that skill can't be read" };
    const edit = kind === "skill-lesson" ? { append: `${/^##\s+lessons/im.test(text) ? "" : "## Lessons\n\n"}- ${p.append.replace(/^[-*]\s*/, "")}` } : { edits: p.edits, append: p.append };
    const r = applyEdits(text, edit);
    if (!r.ok) return { ok: false, why: r.why };
    const diff = unifiedDiff(text, r.text, { path: `${hit.name}/SKILL.md` });
    if (!withinDiffCap(diff)) return { ok: false, why: "the diff is over 200 lines" };
    return { ok: true, p: { ...p, scope: hit.scope, base_sha256: sha256(text), diff: diff.text, ...(kind === "skill-lesson" ? { append: edit.append } : {}) } };
}

function resolveDocEdit({ cwd, p }) {
    const t = resolveDocTarget(cwd, p.target, { create: false });
    if (!t.ok) return { ok: false, why: t.why };
    const text = read(t.abs);
    if (text === null) return { ok: false, why: "that doc can't be read" };
    const r = applyEdits(text, { edits: p.edits, append: p.append });
    if (!r.ok) return { ok: false, why: r.why };
    const diff = unifiedDiff(text, r.text, { path: t.rel });
    if (!withinDiffCap(diff)) return { ok: false, why: "the diff is over 200 lines" };
    return { ok: true, p: { ...p, target: t.rel, base_sha256: sha256(text), diff: diff.text } };
}

bindKind("resolve", RESOLVERS);

/**
 * A pack's dedupe checks for a new-skill draft: → { skill, fired, of } when one says the draft's trigger phrases already fire an existing
 * skill of `inv` (the first check that does wins), else null. A check gets frozen, slim copies (names and scopes, not skill bodies) and may
 * only name a skill of the inventory: anything else is ignored. A check that throws says nothing.
 */
function triggerDuplicate({ cwd, env, p, inv }) {
  const slim = frozenCopy(inv.map((s) => ({ name: s.name, scope: s.scope })));
  for (const check of augmentsFor("skill-new", "dedupe")) {
    let v;
    try {
      v = check({ cwd, env, p: frozenCopy({ target: p.target, body: p.body }), inv: slim });
    } catch {
      continue;
    }
    const skill = v && typeof v.name === "string" ? inv.find((s) => s.name === v.name && (!v.scope || s.scope === v.scope)) : null;
    if (skill && Number.isInteger(v.fired) && Number.isInteger(v.of) && v.of > 0 && v.fired > 0 && v.fired <= v.of) return { skill, fired: v.fired, of: v.of };
  }
  return null;
}

/** The stamp fields of a check's verdict that its pack owns and the proposal's kind allows, as plain JSON of at most 2 KB each; null when none. */
function stampOf(stamp, { pack, kind }) {
  const out = {};
  for (const [k, own] of Object.entries(STAMPS)) {
    if (stamp[k] === undefined || own.pack !== pack || !own.kinds.includes(kind)) continue;
    try {
      const text = JSON.stringify(stamp[k]);
      if (text !== undefined && text.length <= 2000) out[k] = JSON.parse(text);
    } catch {
      // not plain data: dropped
    }
  }
  return Object.keys(out).length ? out : null;
}

/**
 * Check a proposal's target against the disk and fill in what apply needs: the base hash of
 * an existing file, the diff for the review, and the dedup rewrites (a skill-new at 70% or more or a
 * doc-new that repeats a doc becomes an update). The kind's own row does it (resolve); a pack's augment
 * rows then run on the result and may refuse it. A kind with no file to hash passes through.
 * `batch` (optional): the proposals of this same submit that passed their checks before this one, in order; an augment gets a frozen copy.
 */
export function resolveTarget(args) {
  const ctx = { ...args, notes: args.notes ?? new Map() };
  const { p, cfg } = ctx;
  if (p.target && !KINDS[p.kind].refTarget && excluded(p.target, cfg)) return { ok: false, why: "the path is excluded" };
  const own = slotOf(p.kind, "resolve");
  // learning, handoff, test-gap, setup-hint: no file to hash.
  let r = own ? own(ctx) : { ok: true, p: { ...p, base_sha256: null } };
  // A pack's augment rows only judge: each gets a frozen copy and may refuse ({ok:false, why}). Anything else it returns, a changed
  // proposal included, is dropped, so a pack cannot move the target, the kind or the screened text after the checks above ran.
  // (A draft turned into another family's kind is judged by that kind's checks, not the draft's.)
  const judged = r.ok && KINDS[r.p.kind]?.family !== KINDS[p.kind].family ? r.p.kind : p.kind;
  for (const { pack, fn: aug } of augmentEntriesFor(judged, "resolve")) {
    if (!r.ok) break;
    let verdict;
    try {
      verdict = aug({ ...ctx, p: frozenCopy(r.p), batch: frozenCopy(ctx.batch ?? []) }, frozenCopy(r));
    } catch {
      return { ok: false, why: "a check on this kind failed to run" };
    }
    if (verdict && verdict.ok === false) return { ok: false, why: String(verdict.why ?? "refused by a check on this kind").slice(0, 200) };
    // One exception to "judge only": a check may add the named STAMP_KEYS fields (plain data, small), which the record's signature covers.
    const stamped = verdict && verdict.ok === true && verdict.stamp && typeof verdict.stamp === "object" ? stampOf(verdict.stamp, { pack, kind: r.p.kind }) : null;
    if (stamped) r = { ...r, p: { ...r.p, ...stamped } };
  }
  return r;
}
