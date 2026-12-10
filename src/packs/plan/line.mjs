// The plan's session-start line (plugin-packs-2 plan, 3.5): one registry `sessionLines` hook, slot "plan". Where the project has plans it
// also leaves the "newest session in this project" pointer the MCP server uses after a /clear or a resume (spike S4, plan/session.mjs).
// Fail-open: anything that throws adds nothing.

import { adRoot } from "../../ad-root.mjs";
import { packProjectKey } from "../project-key.mjs";
import { approvalState } from "./approval.mjs";
import { planLine } from "./render.mjs";
import { listRecords } from "../store.mjs";
import { STORE, currentPlan, isComplete } from "./store.mjs";
import { parentIsShell, validSession, writeCurrentSession } from "./session.mjs";

/** ctx = { cwd, source, host, sessionId, env, now }  → { full, short } or null */
export async function planSessionLine(ctx) {
  const env = ctx.env ?? process.env;
  const root = adRoot({ env });
  const project = packProjectKey(ctx.cwd, { create: false, env });
  if (!project) return null;
  // The pointer is for the plan tools after a /clear or a resume, so a project that has never had a plan gets none: a start there leaves no file.
  if (validSession(ctx.sessionId) && listRecords(root, STORE, project, { limit: 1 }).length) writeCurrentSession(root, project, { session: ctx.sessionId, source: ctx.source ?? null, ppid: process.ppid, wrapped: parentIsShell() === true }, ctx.now);
  const cur = currentPlan(root, project, ctx.sessionId ?? null, { adopt: true, now: ctx.now });
  if (!cur || isComplete(cur.record)) return null;
  return planLine(cur.record, approvalState(cur.record, { root, project }));
}

/** A cheap, read-only check for the group: does this folder's project have any plan record? (No registry write, no store open.) */
export async function planMayHaveLine(ctx) {
  const env = ctx.env ?? process.env;
  const project = packProjectKey(ctx.cwd, { create: false, env });
  if (!project) return false;
  return listRecords(adRoot({ env }), STORE, project, { limit: 1 }).length > 0;
}
