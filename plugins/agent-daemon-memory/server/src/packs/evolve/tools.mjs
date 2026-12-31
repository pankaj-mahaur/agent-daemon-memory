// The evolve pack's MCP tool: `skills_insights` (read-only). What the skill usage log says about this project's skills: fires, misses,
// corrections, verify pass rate and votes. It reads the log and the index and writes nothing. Skill names and counts only (the log holds
// nothing else), so no untrusted free text reaches the agent from here. The answer starts with the web research switch: the skill-evolve skill
// reads it before it fetches a page, not after the proposal was refused (sources.mjs holds the same switch at submit and at apply).

const DEF = {
  name: "skills_insights",
  title: "Skill usage insights",
  description: "How this project's skills are being used, from the plugin's local usage log: fires (Skill tool, typed /skill, SKILL.md reads), misses (a prompt that scored high against a skill that did not fire), corrections, verify pass rate and votes. Starts with whether the user has turned web research for skills on. Read-only; hashes and skill names only; nothing leaves the machine.",
  inputSchema: {
    type: "object",
    properties: {
      skill: { type: "string", maxLength: 64, description: "one skill's name (default: every skill)" },
      days: { type: "integer", minimum: 1, maximum: 365, description: "how far back to look (default 90)" },
    },
    additionalProperties: false,
  },
  annotations: { title: "Skill usage insights", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
};

/** The switch, as the first line of every answer. */
async function researchLine(env) {
  const [{ researchMode }, { command }, { packSetting }] = await Promise.all([import("./research.mjs"), import("../../product.mjs"), import("../settings.mjs")]);
  if (packSetting("packs.enabled", { env }) === "off") return "Web research for skills: NOT on (the user switched the packs off).";
  const mode = researchMode({ env });
  if (mode === "web") return "Web research for skills: on (the user turned it on).";
  return `Web research for skills: NOT on (evolve.research=${mode}). Only the user can turn it on, in their own terminal: ${command("packs config evolve.research=web")}. Until then a proposal with web sources is refused, so don't fetch pages for one.`;
}

/** The tool body: → text. Never throws. */
export async function skillsInsights(args = {}, ctx = {}) {
  const env = ctx.env ?? process.env;
  const stats = await insights(args, { ...ctx, env });
  try {
    return `${await researchLine(env)}\n${stats}`;
  } catch {
    return stats;
  }
}

async function insights(args, { env, cwd }) {
  try {
    const dir = cwd || env.CLAUDE_PROJECT_DIR || process.cwd();
    const { packSetting } = await import("../settings.mjs");
    if (packSetting("packs.enabled", { env }) === "off") return "The packs are switched off (packs.enabled=off), so there are no skill insights.";
    const { skillStats, renderStats } = await import("./insights.mjs");
    const { safeSkillName } = await import("./log.mjs");
    const skill = typeof args.skill === "string" && args.skill ? safeSkillName(args.skill) : null;
    if (typeof args.skill === "string" && args.skill && !skill) return "skills_insights: that is not a skill name.";
    const days = Number.isInteger(args.days) ? Math.min(365, Math.max(1, args.days)) : 90;
    return renderStats(await skillStats({ cwd: dir, env, days, skill }));
  } catch (e) {
    return `Skill insights unavailable: ${String(e?.message ?? e).split("\n")[0].slice(0, 160)}`;
  }
}

// `call(args, { cwd, env, meta, serverStart })`: the server has already refused an unbound or colliding folder, so `cwd` is the bound project.
export const evolveTools = Object.freeze([Object.freeze({ def: Object.freeze(DEF), call: (args, ctx) => skillsInsights(args ?? {}, { cwd: ctx?.cwd, env: ctx?.env }) })]);
