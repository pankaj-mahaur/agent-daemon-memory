// The one catalog file that may name a host (it is brand-allowlisted for that). An item says what it
// needs, never where it runs; this table turns that into a per-host answer, and says where each host
// keeps skills. The values for the two live hosts were checked against the hosts themselves; every
// other host is "built, acceptance pending", so nothing is claimed for it.
import path from "node:path";
import { claudeConfigDir, codexHomeDir } from "../../env/host-dirs.mjs";
import { CatalogDataError } from "./index.mjs";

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
  return [path.join(claudeConfigDir({ env, home }), "skills")];
}

/**
 * The one folder an install writes a `kind` ("skill", also workflows and presets, or "agent") into;
 * null for a host that is not live, or a place it does not offer. `projectDir` is the repository
 * root. The second host's user skills go to its own config folder, not to the shared user folder:
 * other hosts read that one too and would list an item twice beside their own copy, and the config
 * folder follows the account. The host calls it deprecated and still reads it.
 */
export function installRoot(id, { kind = "skill", scope = "project", home, projectDir, env = process.env } = {}) {
  if (kind !== "skill" && kind !== "agent") throw new Error(`unknown install kind ${kind}`);
  if (!host(id).live) return null;
  if (kind === "skill") return skillRoots(id, { scope, home, projectDir, env })[0];
  if (id === "codex") return scope === "user" ? path.join(codexHomeDir({ env, home }), "agents") : null; // (project agents need trust)
  return path.join(scope === "project" ? path.join(projectDir, ".claude") : claudeConfigDir({ env, home }), "agents");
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

/** Whether this host loads agents from the project; the second one needs the project trusted first. */
export const projectAgents = (id) => host(id) !== HOSTS.codex;

/** Whether an agent file of this host can limit the tools it uses. */
export const limitsTools = (id) => host(id) !== HOSTS.codex;

/** A control character or a line separator: none belongs in a value written on one line. */
export const LINE_BREAKS = /[\u0000-\u0008\u000a-\u001f\u007f-\u009f\u2028\u2029]/;

/**
 * An agent's one file as this host reads it. `body` has its links resolved and ends with one newline,
 * `stamp` says which catalog version it is. The second host drops an agent with a key it does not
 * know and takes no tool list, so the list is said in the instructions.
 */
export function agentFile(id, { as, description, tools, model, body, stamp, comment }) {
  // Written raw into the front matter, where a line break would give the file keys of its own.
  for (const [key, value] of Object.entries({ tools, model })) if (value && LINE_BREAKS.test(String(value))) throw new CatalogDataError(`catalog item ${as}: its ${key} is not one line, so nothing is written`);
  if (!limitsTools(id)) {
    const limit = tools ? `This host does not limit tools for an agent: use only ${tools}.\n\n` : "";
    return { path: `${as}.toml`, text: `# ${comment}\nname = ${JSON.stringify(as)}\ndescription = ${JSON.stringify(description)}\ndeveloper_instructions = ${JSON.stringify(limit + body)}\n` };
  }
  const head = ["---", `name: ${as}`, `description: ${JSON.stringify(description)}`, ...(tools ? [`tools: ${tools}`] : []), ...(model ? [`model: ${model}`] : []), "---", ""];
  return { path: `${as}.md`, text: `${head.join("\n")}${body}\n${stamp}\n` };
}
