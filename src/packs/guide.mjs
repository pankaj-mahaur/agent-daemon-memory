// The guide at session start: one short block that says what this plugin has here, for a session that is new to it (`startup`, `clear`,
// `compact`; a resumed or forked session has the block in its transcript already). It adds what the server's instructions (mcp/tools.mjs
// serverInstructions) can't know: how many notes this project has, which kinds of checks it has, which skills are there, and what the catalog is good for. Plain
// statements, no text of the project's: a number and words from a fixed list.
//
//   cache    <ad root>/state/packs/guide/<project key>.json   {"v": 1, "notes": 23, "checks": ["tests", "lint"], "checkedAt": 1767100000000}
//            written by the memory server shortly after it starts (guide-facts.mjs); the hook only reads it. Without it: the general lines.
//
// Nothing is shown when recall is off here, when `guide.inject=off`, in a folder that is no project, or when an instruction file the session
// loads already has the project block (project-block.mjs). Two renderers call this, as for the pack group (session-group.mjs): the tail hook
// in runSessionStart and the plugin's early branch; a marker per start lets one of them show it. Anything that throws adds nothing.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { adRoot } from "../ad-root.mjs";
import { claudeConfigDir, codexHomeDir } from "../env/host-dirs.mjs";
import { gitRoots } from "../hooks/git-root.mjs";
import { PRODUCT } from "../product.mjs";
import { AGENTS_FILES, CLAUDE_FILES, CODEX_FILES, findBlocks } from "./project-block.mjs";
import { readProjectKey } from "./project-key-read.mjs";
import { readTextInside } from "./store.mjs";

export const GUIDE_MAX = 900;
export const GUIDE_SOURCES = Object.freeze(["startup", "clear", "compact"]);
/** The only words for checks that reach the block. */
export const CHECK_KINDS = Object.freeze(["tests", "lint", "types", "build"]);
export const GUIDE_DIR = Object.freeze(["state", "packs", "guide"]);
export const GUIDE_FACTS_MAX_BYTES = 1024;
const MAX_INSTRUCTION_BYTES = 512 * 1024;

/** The cached facts about a project, each one checked: { notes, checks, checkedAt }, or null. */
export function readGuideFacts({ root, key }) {
  if (!key) return null;
  const r = readTextInside(root, [...GUIDE_DIR], `${key}.json`, { maxBytes: GUIDE_FACTS_MAX_BYTES });
  if (!r.ok) return null;
  try {
    const v = JSON.parse(r.text);
    if (v?.v !== 1) return null;
    return {
      notes: Number.isSafeInteger(v.notes) && v.notes > 0 ? v.notes : 0,
      checks: CHECK_KINDS.filter((k) => Array.isArray(v.checks) && v.checks.includes(k)),
      checkedAt: Number.isSafeInteger(v.checkedAt) ? v.checkedAt : 0,
    };
  } catch {
    return null;
  }
}

/** What the catalog is good for, in a few words. Each one is a kind of task in catalog-moments.mjs. */
export const CATALOG_TOPICS =
  "flaky tests, database changes, code and security review, merges, upgrades, releases, rollbacks, postmortems, launch plans, slow pages and queries, SEO, articles";

/** The block. `skills`: the names that are there, of verify-change and plan-change. `catalog`: are the catalog's tools listed? */
export function guideText({ notes = 0, checks = [], skills = [], catalog = false } = {}) {
  const about = {
    "verify-change": "`verify-change` fits before changed code is called done",
    "plan-change": "`plan-change` fits a change of 6 or more files, or of a schema or config",
  };
  const listed = Object.keys(about).filter((s) => skills.includes(s)).map((s) => about[s]);
  const saved = notes > 0 ? `${notes === 1 ? "1 note is" : `${notes} notes are`} saved here for \`memory_search\`. ` : "";
  return [
    `${PRODUCT.package} in this project:`,
    `- ${saved}Why a value, a file or a test is the way it is often stands in a note and not in the code. \`memory_files\` with a path lists the notes about that file.`,
    catalog ? `- The catalog has reviewed procedures: ${CATALOG_TOPICS}. \`catalog_search\` finds one, \`catalog_get\` reads it.` : null,
    checks.length ? `- Checks here: ${checks.join(", ")}. \`verify_plan\` names the exact commands for the current diff.` : null,
    listed.length ? `- Skills: ${listed.join("; ")}.` : null,
  ].filter(Boolean).join("\n");
}

const readSmall = (file) => {
  try {
    const st = fs.statSync(file);
    return st.isFile() && st.size <= MAX_INSTRUCTION_BYTES ? fs.readFileSync(file, "utf8") : null;
  } catch {
    return null;
  }
};
const holdsBlock = (text) => {
  if (!text?.includes(`${PRODUCT.package}:start`)) return false; // (cheap: nearly every file stops here)
  const { blocks, problem } = findBlocks(text);
  return blocks.length > 0 || problem !== null;
};

/**
 * Does an instruction file this session loads already have the project block: the project's (the session's folder or the top of its
 * repository) or the user's own? Claude Code reads AGENTS.md only where no CLAUDE file is, or where one names it.
 */
export function blockAlreadyLoaded({ host, cwd, env = process.env, home = os.homedir() }) {
  const top = gitRoots(cwd)?.top;
  const dirs = [cwd, ...(top && top !== path.resolve(cwd) ? [top] : [])];
  const texts = (dir, names) => names.map((n) => readSmall(path.join(dir, n))).filter((t) => t !== null);
  if (host === "codex") return [...dirs, codexHomeDir({ env, home })].some((d) => holdsBlock(texts(d, CODEX_FILES)[0]));
  return (
    dirs.some((d) => {
      const claude = texts(d, CLAUDE_FILES);
      return claude.some(holdsBlock) || ((!claude.length || claude.some((t) => t.includes("AGENTS.md"))) && texts(d, AGENTS_FILES).some(holdsBlock));
    }) || texts(claudeConfigDir({ env, home }), ["CLAUDE.md"]).some(holdsBlock)
  );
}

/** The skills a session here can use: the plugin brings them; another route has them only in the host's own skills folder. */
function skillsHere({ host, plugin, env, home, packs }) {
  const names = packs ? ["verify-change", "plan-change"] : ["verify-change"]; // (with the packs off the plan tools only say so)
  if (plugin) return names;
  const dir = path.join(host === "codex" ? codexHomeDir({ env, home }) : claudeConfigDir({ env, home }), "skills");
  return names.filter((n) => fs.existsSync(path.join(dir, n, "SKILL.md")));
}

/** Is recall off for this folder? Looked up without registering it: a folder ad doesn't know has no "off" of its own, so nothing is opened. */
export async function guideRecallOff({ cwd, env = process.env } = {}) {
  const key = readProjectKey(cwd, { env });
  if (!key) return false;
  try {
    const [{ recallMode, briefAllowed }, { db }] = await Promise.all([import("../memory/recall-mode.mjs"), import("../memory/episodic.mjs")]);
    const handle = await db();
    return Boolean(handle) && !briefAllowed(recallMode(handle, key));
  } catch {
    return false;
  }
}

/**
 * The block for this start, or null.
 * @param {{ cwd: string, source?: string|null, sessionId?: string|null, host?: string|null, plugin?: boolean, env?: object, home?: string,
 *           now?: number, recallOff?: boolean|(() => Promise<boolean>), early?: boolean, claim?: boolean, signal?: AbortSignal }} o
 *   recallOff: the answer, or a function asked only when there is a block to show
 *   early, signal: as in renderPackGroup
 */
export async function renderGuide({ cwd, source = null, sessionId = null, host = null, plugin = false, env = process.env, home = os.homedir(), now = Date.now(), recallOff = false, early = false, claim = true, signal } = {}) {
  try {
    if (recallOff === true || !GUIDE_SOURCES.includes(source) || (host !== "claude" && host !== "codex")) return null;
    const { packSettingsView } = await import("./settings.mjs");
    const view = new Map(packSettingsView({ env }).map((x) => [x.key, x.value]));
    if (view.get("guide.inject") === "off") return null;
    const { neverValid } = await import("../memory/scope.mjs");
    if (neverValid(cwd, { env, home }) || blockAlreadyLoaded({ host, cwd, env, home })) return null;
    if (typeof recallOff === "function" && (await recallOff())) return null;
    const root = adRoot({ env });
    const facts = readGuideFacts({ root, key: readProjectKey(cwd, { env }) });
    const { catalogServed } = await import("./catalog-moments.mjs");
    const text = guideText({ ...facts, skills: skillsHere({ host, plugin, env, home, packs: view.get("packs.enabled") !== "off" }), catalog: await catalogServed({ plugin, env }) });
    if (signal?.aborted) return null;
    if (claim) {
      const { claimPackGroupDetailed, releasePackGroup } = await import("./session-group.mjs");
      const mine = { sessionId, source: `guide:${source}`, cwd, early, root, now }; // the group's kind of marker, under a name of its own
      const got = await claimPackGroupDetailed(mine);
      if (!got.ok) return null;
      if (signal?.aborted) {
        if (got.created || got.took) await releasePackGroup(mine);
        return null;
      }
    }
    return text;
  } catch {
    return null;
  }
}

/** The tail hook for runSessionStart (hooks/step-table.mjs SESSION_START_TAIL), a paragraph of its own after what is there. */
export async function guideTail({ opts, text = "", recallOff = false, signal }) {
  const guide = await renderGuide({
    cwd: opts.cwd,
    source: opts.source ?? null,
    sessionId: opts.sessionId ?? null,
    host: opts.host ?? null,
    plugin: opts.plugin === true,
    env: opts.env ?? process.env,
    now: opts.now ?? Date.now(),
    recallOff: recallOff === true || opts.recall === false,
    ...(signal ? { signal } : {}),
  });
  return guide && text ? `\n${guide}` : guide;
}
