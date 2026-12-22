// The one catalog file that may name a host (it is brand-allowlisted for that). An item says what it
// needs, never where it runs; this table turns that into a per-host answer, and says where each host
// keeps skills. The values for the two live hosts were checked against the hosts themselves; every
// other host is "built, acceptance pending", so nothing is claimed for it.
import path from "node:path";
import { codexHomeDir } from "../../env/host-dirs.mjs";

export const NEEDS = Object.freeze(["subagents", "worktrees", "shell", "git", "web", "browser", "mcp", "hooks"]);
/** "probe": depends on the machine or a connected tool, so say what to check and claim nothing. */
export const SUPPORT = Object.freeze(["yes", "partial", "probe", "unverified"]);

const table = (values) => Object.freeze(Object.fromEntries(NEEDS.map((n) => [n, values[n] ?? "unverified"])));
const PROBED = { git: "probe", web: "probe", browser: "probe" };
const BETA = table(PROBED);

export const HOSTS = Object.freeze({
  "claude-code": Object.freeze({
    live: true,
    instructions: "CLAUDE.md",
    needs: table({ ...PROBED, subagents: "yes", worktrees: "yes", shell: "yes", mcp: "yes", hooks: "yes" }),
  }),
  codex: Object.freeze({
    live: true,
    instructions: "AGENTS.md",
    // Subagents are on by default but cannot be limited to a tool list; hooks need the user's trust.
    needs: table({ ...PROBED, subagents: "yes", worktrees: "yes", shell: "yes", mcp: "yes", hooks: "partial" }),
  }),
  cursor: Object.freeze({ live: false, instructions: ".cursorrules", needs: BETA }),
  gemini: Object.freeze({ live: false, instructions: "GEMINI.md", needs: BETA }),
  copilot: Object.freeze({ live: false, instructions: "copilot-instructions.md", needs: BETA }),
});

function host(id) {
  if (!Object.hasOwn(HOSTS, id)) throw new Error(`unknown host ${id}`);
  return HOSTS[id];
}

export function needSupport(id, need) {
  if (!NEEDS.includes(need)) throw new Error(`unknown need ${need}`);
  return host(id).needs[need];
}

/** True when some live host has only part of what the item needs. */
export const hostLimited = (needs = []) => Object.values(HOSTS).some((h) => h.live && needs.some((n) => h.needs[n] === "partial"));

/** How a user (or an item's text) names an installed skill or command on this host. */
export function commandForm(id, name) {
  host(id);
  return `${id === "codex" ? "$" : "/"}${name}`;
}

/**
 * The folders a live host loads skills from, the one to write first. Beta hosts have none here.
 * The second user folder of the second host is its current one; the first is older and still read.
 */
export function skillRoots(id, { scope = "user", home, projectDir, env = process.env } = {}) {
  if (!host(id).live) return [];
  if (scope === "project") return [path.join(projectDir, id === "codex" ? ".agents" : ".claude", "skills")];
  if (id === "codex") return [path.join(codexHomeDir({ env, home }), "skills"), path.join(home, ".agents", "skills")];
  return [path.join(home, ".claude", "skills")];
}

/** Files beside a rendered skill that only one host reads: the second host's "typed only". */
export function skillPolicyFiles(id, meta) {
  host(id);
  return id === "codex" && meta.delivery !== "listed" ? [{ path: "agents/openai.yaml", text: "policy:\n  allow_implicit_invocation: false\n" }] : [];
}

/**
 * Front-matter lines only one host reads. The rest of a rendered skill is the same bytes everywhere;
 * the second host gets the same "typed only" effect from a policy file beside the skill.
 */
export function frontMatterExtras(id, meta) {
  host(id);
  if (id !== "claude-code") return [];
  const out = [];
  if (meta.delivery !== "listed") out.push("disable-model-invocation: true");
  if (meta.paths?.length) out.push(`paths: ${JSON.stringify(meta.paths)}`);
  return out;
}
