// The plan records (plugin-packs-2 plan, 4.1): <ad root>/memory/plans/<project>/<planId>.json, written through packs/store.mjs
// (link-safe, 0600, an agent-seal MAC bound to the place). Agent-side code: the MCP tools and the hooks use it.
//
//   submitPlan   a new plan for this session (refuses without a session, with a lint error, over 6 KB, or with a secret in it)
//   amendPlan    change the session's plan
//   currentPlan  the session's plan: its pointer, else (read paths) the project's newest open plan from the last 14 days
//   readPlan, listPlans, writePlan
//
// Two writers can meet (two MCP servers on one plan): each re-reads right before it writes and retries, so one never
// writes over a plan that changed under it with a stale copy.

import { holdsSecret } from "../../wrapup/scrub.mjs";
import { listRecords, readRecord, writeRecord } from "../store.mjs";
import { LIMITS, PLAN_ID, PlanInvalid, cleanFields, cleanLine, newPlanId, progress, recordSize, textsOf } from "./model.mjs";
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

/** Write a plan record (the store adds `format` and the agent seal). The approval fields of an older version are left out. The size and secret checks are the callers' (submit, amend); a rewrite of what is stored passes. */
export function writePlan(root, project, rec) {
  const { mac: _mac, format: _format, hash: _hash, approval: _approval, waiver: _waiver, ...body } = rec;
  return writeRecord(root, STORE, project, rec.id, body);
}

function check(rec, cwd, planned = null) {
  const lint = lintPlan(rec, { cwd, planned });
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
  };
  const lint = check(rec, cwd);
  writePlan(root, project, rec);
  writePlanPointer(root, session, { planId: rec.id, project }, now);
  return { record: rec, lint };
}

const indexes = (v, n, what) => {
  if (v === undefined || v === null) return [];
  if (Number.isInteger(v)) v = [v]; // one step, given as a bare number
  if (!Array.isArray(v) || v.some((i) => !Number.isInteger(i) || i < 1)) throw new PlanInvalid([`${what} must be checklist numbers (1, 2, ...)`]);
  const bad = v.find((i) => i > n);
  if (bad !== undefined) throw new PlanInvalid([`${what}: the checklist has ${n} item${n === 1 ? "" : "s"}, there is no ${bad}`]);
  return v;
};

/**
 * Change the session's plan. `input`: any of title, goal, files, checklist, acceptance, risks, done (checklist
 * numbers to tick), reopen (numbers to untick), note. → { record, lint }.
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
    rec.updated = now;
    const lint = check(rec, cwd, old.files);
    // Another writer may have changed the plan since it was read: look again, and start over if it did.
    const again = readPlan(root, project, old.id);
    if (JSON.stringify(again) !== JSON.stringify(old)) continue;
    writePlan(root, project, rec);
    writePlanPointer(root, session, { planId: rec.id, project }, now);
    return { record: rec, lint };
  }
  return refuse("the plan changed while it was being updated: try again");
}
