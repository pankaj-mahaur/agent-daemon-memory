// The plan records (plugin-packs-2 plan, 4.1): <ad root>/memory/plans/<project>/<planId>.json, written through packs/store.mjs
// (link-safe, 0600, an agent-seal MAC bound to the place). Agent-side code: the MCP tools and the hooks use it. It cannot make
// an approval: that is a user-seal record minted only by plan/approve-hook.mjs, and it is only carried here (a rewrite keeps it;
// a change to a hashed field removes it).
//
//   submitPlan   a new plan for this session (refuses without a session, with a lint error, over 6 KB, or with a secret in it)
//   amendPlan    change the session's plan: hashed fields void the approval, ticks, notes and risks do not
//   currentPlan  the session's plan: its pointer, else (read paths) the project's newest open plan from the last 14 days
//   readPlan, listPlans, writePlan
//
// Two writers can meet (the approve hook and an MCP amend): each re-reads right before it writes and retries, so one never
// writes over a plan that changed under it with a stale copy.

import { holdsSecret } from "../../wrapup/scrub.mjs";
import { listRecords, readRecord, writeRecord } from "../store.mjs";
import { LIMITS, PLAN_ID, PlanInvalid, cleanFields, cleanLine, hashOf, newPlanId, progress, recordSize, textsOf } from "./model.mjs";
import { lintPlan } from "./lint.mjs";
import { readPlanPointer, validSession, writePlanPointer } from "./session.mjs";

export const STORE = "plans";
export const ADOPT_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_LIST = 50;

export class PlanRefused extends Error {
  constructor(message) {
    super(message);
    this.name = "PlanRefused";
  }
}
const refuse = (m) => {
  throw new PlanRefused(m);
};

export const isComplete = (rec) => {
  const p = progress(rec);
  return p.total > 0 && p.done === p.total;
};

/** One record, or null (absent, or it failed any check of the store: a link, a bad MAC, a bad format). */
export function readPlan(root, project, id) {
  if (!PLAN_ID.test(String(id))) return null;
  try {
    const rec = readRecord(root, STORE, project, id);
    return rec && rec.id === id && rec.project === project ? rec : null;
  } catch {
    return null;
  }
}

/** The project's plans, newest first (at most MAX_LIST read). */
export function listPlans(root, project) {
  try {
    return listRecords(root, STORE, project, { limit: 500 })
      .filter((n) => PLAN_ID.test(n))
      .slice(-MAX_LIST)
      .reverse()
      .map((n) => readPlan(root, project, n))
      .filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * The plan this session works on. A pointer names it; with none, `adopt` lets a read take the project's newest open plan
 * (not complete, touched in the last 14 days). → { record, via: "pointer"|"adopted" } or null.
 */
export function currentPlan(root, project, session, { adopt = false, now = Date.now() } = {}) {
  const ptr = readPlanPointer(root, session);
  if (ptr && ptr.project === project) {
    const rec = readPlan(root, project, ptr.planId);
    if (rec) return { record: rec, via: "pointer" };
  }
  if (!adopt) return null;
  const open = listPlans(root, project).find((r) => !isComplete(r) && now - (Number(r.updated) || 0) <= ADOPT_MS);
  return open ? { record: open, via: "adopted" } : null;
}

/** Write a plan record (the store adds `format` and the agent seal). The size and secret checks are the callers' (submit, amend); a rewrite of what is stored passes. */
export function writePlan(root, project, rec) {
  const { mac: _mac, format: _format, ...body } = rec;
  return writeRecord(root, STORE, project, rec.id, body);
}

function check(rec, cwd) {
  const lint = lintPlan(rec, { cwd });
  const errors = lint.findings.filter((f) => f.level === "error");
  if (errors.length) throw new PlanInvalid(errors.map((e) => e.text));
  // (the review rounds are the reviewers' record, capped on their own: they do not count against the plan's size)
  if (recordSize({ ...rec, rounds: [] }) > LIMITS.record) refuse(`the plan is over ${LIMITS.record / 1024} KB: shorten it`);
  if (textsOf(rec).some((t) => holdsSecret(t))) refuse("the plan holds what looks like a secret (a key, token or password): remove it and submit again");
  return lint;
}

/** A new plan for this session → { record, lint }. */
export function submitPlan({ root, project, session, cwd = null, input, now = Date.now() }) {
  if (!validSession(session)) refuse("no session id");
  const f = cleanFields(input);
  const rec = {
    id: newPlanId(now),
    project,
    session,
    title: f.title,
    goal: f.goal,
    files: f.files,
    checklist: (f.checklist ?? []).map((text) => ({ text, done: false })),
    acceptance: f.acceptance,
    risks: f.risks ?? [],
    notes: [],
    created: now,
    updated: now,
    rounds: [],
    approval: null,
    waiver: null,
  };
  rec.hash = hashOf(rec);
  const lint = check(rec, cwd);
  writePlan(root, project, rec);
  writePlanPointer(root, session, { planId: rec.id, project }, now);
  return { record: rec, lint };
}

const indexes = (v, n, what) => {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.some((i) => !Number.isInteger(i) || i < 1)) throw new PlanInvalid([`${what} must be checklist numbers (1, 2, ...)`]);
  const bad = v.find((i) => i > n);
  if (bad !== undefined) throw new PlanInvalid([`${what}: the checklist has ${n} item${n === 1 ? "" : "s"}, there is no ${bad}`]);
  return v;
};

/**
 * Change the session's plan. `input`: any of title, goal, files, checklist, acceptance (these are hashed), risks, done (checklist
 * numbers to tick), reopen (numbers to untick), note. → { record, lint, hashChanged, hadApproval }.
 */
export function amendPlan({ root, project, session, cwd = null, input, now = Date.now() }) {
  if (!validSession(session)) refuse("no session id");
  for (let attempt = 0; attempt < 3; attempt++) {
    const cur = currentPlan(root, project, session, { adopt: true, now });
    if (!cur) refuse("this session has no plan to amend: submit one first");
    const old = cur.record;
    const f = cleanFields(input, { partial: true });
    const rec = { ...old, ...f };
    if (f.checklist) {
      const pool = (old.checklist ?? []).map((c) => ({ ...c, used: false }));
      rec.checklist = f.checklist.map((text) => {
        const hit = pool.find((c) => !c.used && c.text === text);
        if (hit) hit.used = true;
        return { text, done: hit ? hit.done === true : false };
      });
    } else rec.checklist = (old.checklist ?? []).map((c) => ({ ...c }));
    const n = rec.checklist.length;
    for (const i of indexes(input?.done, n, "done")) rec.checklist[i - 1].done = true;
    for (const i of indexes(input?.reopen, n, "reopen")) rec.checklist[i - 1].done = false;
    if (input?.note !== undefined) {
      const note = cleanLine(input.note);
      if (!note) throw new PlanInvalid(["note is empty"]);
      if (note.length > LIMITS.note) throw new PlanInvalid([`note is over ${LIMITS.note} characters`]);
      rec.notes = [...(old.notes ?? []), { text: note, at: now }].slice(-LIMITS.notes);
    }
    const hash = hashOf(rec);
    const hashChanged = hash !== hashOf(old);
    const hadApproval = old.approval != null || old.waiver != null;
    rec.hash = hash;
    if (hashChanged) {
      // what the user approved is not this plan any more
      rec.approval = null;
      rec.waiver = null;
    }
    rec.updated = now;
    const lint = check(rec, cwd);
    // Another writer (the approve hook) may have changed the plan since it was read: look again, and start over if it did.
    const again = readPlan(root, project, old.id);
    if (!again || again.updated !== old.updated || JSON.stringify(again.approval) !== JSON.stringify(old.approval)) continue;
    writePlan(root, project, rec);
    writePlanPointer(root, session, { planId: rec.id, project }, now);
    return { record: rec, lint, hashChanged, hadApproval };
  }
  return refuse("the plan changed while it was being updated: try again");
}
