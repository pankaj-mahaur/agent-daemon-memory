// What the flows layer ships (F1-lite plus F1f's `fix` and `project`), by kind, and the host's bundled
// skill names no flows name may take (`prove` is a typed alias).
// Data only; the checks in validate.mjs and budgets.mjs read it.

import { PRODUCT } from "../product.mjs";

/** The F1-lite presets, and the ones only F1-full ships (an install with both is a full version). */
export const LITE_PRESETS = Object.freeze(["build", "iterate", "critique", "parallel"]);
export const FULL_PRESETS = Object.freeze(["fix", "project"]);
export const PRESETS = Object.freeze([...LITE_PRESETS, ...FULL_PRESETS]);
export const TYPED_BLOCKS = Object.freeze(["plan", "retro", "apply", "undo", "prove"]);
/** F5: typed blocks after F1 (`evolve`: an improved copy of a user's skill, review-gated). */
export const LATER_BLOCKS = Object.freeze(["evolve"]);
/** Self-triggering skills: the only ones in the host's listing. */
export const MODEL_SKILLS = Object.freeze(["next"]);
/**
 * Agents the memory plugin owns (the verify pack, keep the verifier in memory): flows reuses
 * them by name and never ships its own copy, so there is one verifier, not two (validate.mjs checks).
 */
export const MEMORY_AGENTS = Object.freeze(["verifier"]);
export const ROLES = Object.freeze(["scout", "planner", "implementer", "implementer-skills", "tester", "reviewer", "validator", "evaluator", "integrator", "researcher"]);
export const WORKFLOWS = Object.freeze(["build-run", "iterate-run", "critique-run", "parallel-run", "fix-run", "project-run"]);

/** Roles that only read: no shell, no edits, no Skill tool. */
export const READ_ONLY_ROLES = Object.freeze(["scout", "planner", "reviewer", "validator", "evaluator", "researcher"]);
/**
 * Web tools: only the researcher gets them, and then no repo-reading tools :
 * a fetched page could otherwise steer a role into reading the user's files and sending them out in a URL.
 */
export const WEB_TOOLS = Object.freeze(["WebSearch", "WebFetch"]);
export const WEB_ROLES = Object.freeze(["researcher"]);
/** The only role with the Skill tool. */
export const SKILL_ROLE = "implementer-skills";
export const READ_TOOLS = Object.freeze(["Read", "Grep", "Glob"]);

/**
 * Skills Claude Code bundles (2.1.332, plus the bundled skills this host lists):
 * a bare `/verify` goes to the bundled one, so no flows name may equal any of these.
 */
export const HOST_BUNDLED = Object.freeze([
  "verify", "run", "debug", "batch", "simplify", "code-review", "loop", "goal",
  "schedule", "init", "security-review", "review", "ship", "steward", "update-config",
  "keybindings-help", "claude-api", "workflow-authoring", "plugin-authoring", "fewer-permission-prompts",
]);

/**
 * The memory server's verify tools (the verify pack's MCP API): the only memory-package capability a run role
 * has, and only these two roles, each with its own share: the tester runs the checks (`verify_run`, `verify_trust`),
 * the validator only reads the engine's record (`verify_status`, which writes nothing). A plugin's MCP tools are
 * mcp__plugin_<plugin>_<server>__<tool> and an installed server's are mcp__<server>__<tool>, so a role lists both
 * spellings (an unknown name in `tools:` is ignored).
 */
export const VERIFY_TOOLS = Object.freeze(["verify_run", "verify_trust", "verify_status"]);
export const VERIFY_ROLE_TOOLS = Object.freeze({ tester: Object.freeze(["verify_run", "verify_trust"]), validator: Object.freeze(["verify_status"]) });
export const VERIFY_ROLES = Object.freeze(Object.keys(VERIFY_ROLE_TOOLS));
export const verifyToolNames = (tools = VERIFY_TOOLS) =>
  tools.flatMap((t) => [`mcp__plugin_${PRODUCT.plugin}_${PRODUCT.mcpServerKey}__${t}`, `mcp__${PRODUCT.mcpServerKey}__${t}`]);
