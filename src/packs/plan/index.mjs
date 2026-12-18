// The plan pack's registrations (plugin-packs-2 plan, 3.2). The shared files read only these fields, so this pack edits this file and
// its own new files.
//   steps, typedHandlers   hook steps (plan-guard and plan-stop come with PL3). The typed approve is the one user-only handler: it is
//                          loaded by name from the prompt hook (hooks/core/pack-typed.mjs), not through here, because nothing agent-side
//                          may reach it (test/packs-seal-callers.test.mjs)
//   typed                  the typed `plan` command (verbs: submit, status, approve, snooze)
//   tools                  [{ def, call }]: the MCP tools and their handlers (loaded when called)
//   sessionLines           the plan line at session start (slot "plan")
//   skills                 plan-change (the one model-invocable router), plan-write and plan-track (typed only), plan-review (typed only, Claude Code only: it runs the reviewer agents)
//   stores                 the plans record folder is in packs/store.mjs RECORD_STORES (and so in the privacy lists)
// This file imports pure modules only: the registry is read by the MCP server's tool list and by the installers.

import { PLAN_GET, PLAN_WRITE } from "./tool-defs.mjs";
import { PLAN_COMMAND } from "./typed.mjs";

export const steps = [];
export const typedHandlers = [];
export const typed = [PLAN_COMMAND];
export const tools = [
  { def: PLAN_GET, call: (args, ctx) => import("./tools.mjs").then((m) => m.planGetTool(args, ctx)) },
  { def: PLAN_WRITE, call: (args, ctx) => import("./tools.mjs").then((m) => m.planWriteTool(args, ctx)) },
];
export const kinds = [];
export const briefBlocks = [];
export const sessionLines = [{ slot: "plan", has: (ctx) => import("./line.mjs").then((m) => m.planMayHaveLine(ctx)), run: (ctx) => import("./line.mjs").then((m) => m.planSessionLine(ctx)) }];
export const skills = [
  { name: "plan-change", dir: "skills/plan/plan-change", router: true },
  { name: "plan-write", dir: "skills/plan/plan-write", router: false },
  { name: "plan-track", dir: "skills/plan/plan-track", router: false },
  { name: "plan-review", dir: "skills/plan/plan-review", router: false, hosts: ["claude"] },
];
export const stores = [];
