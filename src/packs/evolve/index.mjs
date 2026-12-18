// The evolve pack's registrations (plugin-packs-2 plan, 3.2): the skill usage log and index (E1), the local research evidence (E1L), the trigger regression gate (E2, in `kinds`: gate.mjs), the new-skill dedupe, listing budget and weekly cap (E3, budget.mjs), and web research and retire (E4: `skills`, and in `kinds` research.mjs and retire.mjs).
// The shared files read only these fields, so a lane edits this file and its own new files, not the shared ones.
//   steps, typedHandlers, typed, tools   hook steps, typed commands and MCP tools
//   kinds                                wrap-up kind rows and augment rows (src/wrapup/kinds.mjs)
//   briefBlocks, sessionLines            wrap-up brief blocks and session-start lines
//   skills, stores                       shipped skills and store folders (privacy lists)
//
// The hook rows themselves are in hooks/step-table.mjs (inline: it imports nothing, and lazy-loads ./hooks.mjs); the pack's registrations are these fields.
import { evolveTools } from "./tools.mjs";
import { noticeLine } from "./notice.mjs";
import { kinds as evolveKinds } from "./kinds.mjs";

export const steps = ["skill-log", "skill-log-prompt", "skill-index-refresh"];
export const typedHandlers = [];
export const typed = [];
export const tools = [...evolveTools];
export const kinds = [...evolveKinds];
// The brief's evolve block (E1L): local evidence for recurring lessons, at most 2,000 characters. Lazy: the block loads the database and the
// skill folders only when a brief is built.
export const briefBlocks = [{ name: "evolve", title: "skill evolution: local evidence for recurring lessons", max: 2000, run: (ctx) => import("./block.mjs").then((m) => m.evolveBlock(ctx)) }];
export const sessionLines = [noticeLine];
// The typed-only skill that does the opt-in web research (E4): the user types it, the agent fetches at most 3 pages and proposes with `sources`.
export const skills = [{ name: "skill-evolve", dir: "skills/evolve/skill-evolve", router: false }];
export const stores = [];
