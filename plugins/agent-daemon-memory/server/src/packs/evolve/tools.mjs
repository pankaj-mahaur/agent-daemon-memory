// The evolve pack's MCP tool: `skills_insights` (read-only). What the skill usage log says about this project's skills: fires, misses,
// corrections, verify pass rate and votes. It reads the log and the index and writes nothing. Skill names and counts only (the log holds
// nothing else), so no untrusted free text reaches the agent from here.

const DEF = {
  name: "skills_insights",
  title: "Skill usage insights",
  description: "How this project's skills are being used, from the plugin's local usage log: fires (Skill tool, typed /skill, SKILL.md reads), misses (a prompt that scored high against a skill that did not fire), corrections, verify pass rate and votes. Read-only; hashes and skill names only; nothing leaves the machine.",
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

/** The tool body: → text. Never throws. */
export async function skillsInsights(args = {}, { env = process.env, cwd } = {}) {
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
