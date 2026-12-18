// The handoff pack's registrations (plugin-packs-2 plan 3.2). The shared files read only these fields, so this pack edits this file and its own
// new files, not the shared ones.
//   steps, typedHandlers, typed, tools   hook steps, typed commands and MCP tools
//   kinds                                wrap-up kind rows and augment rows (src/wrapup/kinds.mjs)
//   briefBlocks, sessionLines            wrap-up brief blocks and session-start lines
//   skills, stores                       shipped skills and store folders (privacy lists)
import fs from "node:fs";
import path from "node:path";
import { adRoot } from "../../ad-root.mjs";
import { handoffKind } from "./kind.mjs";
import { handoffTools } from "./tools.mjs";

export const steps = [];
export const typedHandlers = [];
export const typed = [];
export const tools = [...handoffTools];
// The v2 body replaces the core free-text handoff kind (kinds.mjs `replaces`).
export const kinds = [handoffKind];
export const briefBlocks = [];
// The session-start line (session-group.mjs): the latest draft of this worktree and branch, with its drift verdict.
// `has`: no handoff store folder yet (nothing was ever drafted) means the pack costs a session start nothing: no git, no lookup.
export const sessionLines = [{ slot: "handoff", has: (ctx) => storeExists(ctx?.env), run: (ctx) => import("./session-line.mjs").then((m) => m.handoffLine(ctx)) }];
export const skills = [];
export const stores = [];

/** Is there a handoff store in this start's ad root (the env the start runs with, not the process's)? */
function storeExists(env = process.env) {
  try {
    return fs.statSync(path.join(adRoot({ env }), "memory", "handoffs")).isDirectory();
  } catch {
    return false;
  }
}
