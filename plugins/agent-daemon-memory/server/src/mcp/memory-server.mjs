#!/usr/bin/env node
// agent-daemon memory MCP server: pull-based retrieval of this project's
// memory, over stdio (newline-delimited JSON-RPC). The transport only:
//   mcp/protocol.mjs  the two MCP eras (legacy initialize, 2026-07-28 _meta)
//   mcp/tools.mjs     tool definitions and annotations
//   memory/service.mjs  what each tool returns, as data
//   mcp/render.mjs    how notes are shown (memory/render-safe.mjs on every note)
//
// The tools, in progressive disclosure (cheap index → context → detail):
//   memory_search(query, scope?, limit?), memory_recent(limit?), memory_files(path)
//   memory_timeline(id, limit?), memory_get(ids), memory_profile(), memory_stats()
//   user_facts_list(), memory_feedback(id, verdict)
//   verify_status(cwd?, session?, run?, expect?), verify_run(cwd?, budget?, session?, run?), verify_trust(cwd?, base?, mutate?, run?)
// With --capture auto|tools (P5.2): memory_record_correction, memory_record_learning,
// whose notes are served tagged unreviewed (memory/capture.mjs).
// Read-only except memory_feedback, memory_get's retrieval counter and the record
// tools' pending notes. Local ~/.agent-daemon/episodic.db; no network.
//
// Scope (memory/scope.mjs, plan §M): one process is bound to one project at
// start and no tool argument changes it: --project <dir>, else
// AD_MEMORY_PROJECT (ad's engine, per thread), else CLAUDE_PROJECT_DIR (only
// with --host claude-code), else a working folder that looks like a project.
// Unbound, or sharing its memory key with another folder: it serves nothing.
// --allow-cross-project (launch config only) serves every project's notes.
//
// Flags: --project <dir>, --host <id>, --capture hooks|tools|auto|off (P5.2),
// --allow-cross-project, --db <file>, --packs flows,catalog, --plugin (the Claude Code
// plugin's own entry).
//
// Register (Claude Code):
//   claude mcp add agent-daemon-memory -- node <abs path to this file> --host claude-code

// stdout is the protocol channel: anything a module logs goes to stderr.
console.log = console.error;

import fs from "node:fs";
import { createRequire } from "node:module";
import { createLineReader } from "./lines.mjs";
import { db, representationToMarkdown } from "../memory/episodic.mjs";
import { resolveMemoryScope, withAliasKeys } from "../memory/scope.mjs";
import { withProjectId } from "../memory/projects.mjs";
import { syncProjectKeys } from "../memory/project-db.mjs";
import { slugCollides } from "../memory/safety.mjs";
import { profileNeutralizer } from "../memory/render-safe.mjs";
import { createMemoryService } from "../memory/service.mjs";
import { createSession, handle } from "./protocol.mjs";
import { CAPTURE_MODES, MAX_IDS, MAX_RESULTS, MAX_TIMELINE, PACK_TOOL_ROWS, serverInstructions, toolsFor, withAlwaysLoad } from "./tools.mjs";
import { captureExplicit } from "../memory/capture.mjs";
import { hostId } from "../memory/host-ids.mjs";
import { runMemoryMaintenance } from "../memory/maintenance.mjs";
import { renderDetailed, renderFacts, renderLearnings, renderProfile, renderTimeline } from "./render.mjs";
import { PRODUCT } from "../product.mjs";
import { PACK_SETTING_DEFS, packSetting, packSettingSet } from "../packs/settings.mjs";
import { createContext, getContext, setDefaultContext } from "../env/context.mjs";

export const UNBOUND_TEXT = "This memory server isn't bound to a project (the host didn't say which folder is open), so it shows nothing. Open a project folder, or pass --project.";
export const COLLISION_TEXT = "This folder shares its memory key with another folder, so ad keeps its notes out until each project gets its own ID. See ad doctor.";
export const storeUnavailable = (why) => `Memory store unavailable (${why}). Run ad doctor.`;

// `--name value`, or `--name=value` (how the MCP Registry passes a named argument).
const argValue = (name) => {
  const i = process.argv.indexOf(name);
  if (i >= 0) return process.argv[i + 1];
  const joined = process.argv.find((a) => a.startsWith(`${name}=`));
  return joined === undefined ? undefined : joined.slice(name.length + 1);
};
// --app ad: ad's own server (replies name ad's commands, ad's paths are protected). A label
// for names and paths only; no gate reads it. A context a host set already (runServer) stays.
{
  const app = argValue("--app");
  if (app !== undefined && getContext().appId !== app) setDefaultContext(createContext({ appId: app }));
}
// A host that didn't expand a variable in its config (Cursor leaves ${PLUGIN_ROOT}
// as it is, P5.4): stop with a clear line instead of reading a wrong path. The
// --project value is the exception: a window with no folder open can leave
// ${workspaceFolder} as it is, and an invalid project is already skipped, with a note.
const unexpanded = process.argv.slice(2).find((a, i, all) => a.includes("${") && all[i - 1] !== "--project" && !a.startsWith("--project="));
if (unexpanded !== undefined) {
  process.stderr.write(`${PRODUCT.mcpServerKey}: the host didn't expand ${unexpanded}; this host needs the installer route.\n`);
  process.exit(2);
}

if (argValue("--db")) process.env.AD_MEMORY_DB = argValue("--db");

const VERSION = (() => {
  try {
    return createRequire(import.meta.url)("../../package.json").version;
  } catch {
    return "0.0.0";
  }
})();
const serverInfo = { name: PRODUCT.mcpServerKey, version: VERSION };

// --capture: auto (default; the record tools defer to live hooks), tools, hooks or off.
const CAPTURE = (() => {
  const v = argValue("--capture");
  if (v === undefined) return "auto";
  if (CAPTURE_MODES.includes(v)) return v;
  process.stderr.write(`[agent-daemon memory] ignoring --capture ${v} (auto, tools, hooks, off)\n`);
  return "auto";
})();
const HOST = hostId(argValue("--host"));
// --packs flows (F2): the flows pack's four tools, listed only when asked for, so the
// default tools/list is unchanged. Loaded only then.
const PACKS = String(argValue("--packs") ?? "").split(",").filter(Boolean);
const FLOWS_PACK = PACKS.includes("flows") ? await import("./flow-tools.mjs") : null;
// The user's switches, read once, at start. Settings that can't be read are the defaults.
const readSwitch = (read, fallback) => {
  try {
    return read();
  } catch {
    return fallback;
  }
};
const switchOn = (key) => readSwitch(() => packSetting(key), PACK_SETTING_DEFS[key].default) === "on";
const PACKS_ON = switchOn("packs.enabled");
// The catalog's tools: `--packs catalog`, or the user's sealed catalog.serve=on with the packs on. The installer writes the flag because
// the user asked for it (`install --catalog`), so there it settles the matter. The plugin's entry (--plugin) has it for everybody: there it
// is only the default, and the user's own catalog.serve=off, or the packs off, wins.
const catalogServe = () => {
  const flag = PACKS.includes("catalog");
  if (flag && !process.argv.includes("--plugin")) return true;
  if (!PACKS_ON) return false;
  return flag ? readSwitch(() => packSettingSet("catalog.serve"), null) !== "off" : switchOn("catalog.serve");
};
const CATALOG_PACK = catalogServe() ? await import("./catalog-tools.mjs") : null;
const RECORDERS = { memory_record_correction: "correction", memory_record_learning: "learning" };

// The in-flight promise is cached, so concurrent first calls resolve once.
let SCOPE_PROMISE = null;
function memoryScope() {
  // A failed bind (a newer store, a locked one) is tried again on the next call.
  SCOPE_PROMISE ??= bindScope().catch((e) => {
    SCOPE_PROMISE = null;
    throw e;
  });
  return SCOPE_PROMISE;
}
async function bindScope() {
  // A store owned by a newer version: bind without it (record tools journal instead).
  const handle_ = await db().catch((e) => {
    if (e?.code === "AD_STORE_NEWER") return null;
    throw e;
  });
  const collides = handle_ ? (key, dir) => slugCollides(handle_, key, dir) : undefined;
  let scope;
  if (process.argv.includes("--allow-cross-project")) scope = { kind: "cross-project", dir: null, keys: null, source: "--allow-cross-project" };
  else {
    scope = withAliasKeys(resolveMemoryScope({ project: argValue("--project"), env: process.env, cwd: process.cwd(), host: argValue("--host"), collides }), { collides });
    // The project's id (P7.1a): a folder sharing its slug with another is served by id.
    const bound = withProjectId(scope);
    if (bound !== scope && handle_?.raw) {
      try {
        syncProjectKeys(handle_.raw);
      } catch {
        // the next open mirrors it
      }
    }
    scope = bound;
  }
  // Tests only: where the server bound itself.
  if (process.env.AD_MEMORY_DEBUG_FILE) {
    try {
      fs.writeFileSync(process.env.AD_MEMORY_DEBUG_FILE, JSON.stringify({ kind: scope.kind, source: scope.source, key: scope.keys?.[0] ?? null, keys: scope.keys }));
    } catch (e) {
      process.stderr.write(`[agent-daemon memory] debug file: ${e.message}\n`);
    }
  }
  return scope;
}
// Bind at start (one scope per process), not on the first tool call.
memoryScope().catch((e) => process.stderr.write(`[agent-daemon memory] scope: ${e.message}\n`));
// A long-lived process: the one-time memory upkeep runs here, never in a hook.
// It is synchronous: a short budget, after the first requests (the rest next start).
// Then the facts the guide at session start shows (packs/guide.mjs): the next start reads them.
setTimeout(async () => {
  await runMemoryMaintenance({ budgetMs: 1000 }).catch(() => {});
  try {
    const s = await memoryScope();
    if (s.kind === "project" && s.dir) await (await import("../packs/guide-facts.mjs")).refreshGuideFacts({ cwd: s.dir, keys: s.keys });
  } catch {
    // the guide shows its general lines
  }
  // And the names of the files its notes mention (packs/file-notes.mjs), for the hook that must not open the store to look.
  try {
    const s = await memoryScope();
    if (s.kind === "project" && s.dir) await (await import("../packs/file-notes-index.mjs")).refreshFileNames({ cwd: s.dir, keys: s.keys });
  } catch {
    // the notes about a file are not shown
  }
}, 2000).unref();

let SERVICE = null;
const SERVER_START = Date.now();
/** The session a call belongs to: after /clear or a resume no longer the one this process was started for (packs/plan/session.mjs). */
async function callingSession(cwd, meta) {
  const own = process.env.CLAUDE_CODE_SESSION_ID || process.env.AD_SESSION_ID || null;
  try {
    const [{ resolveSession }, { packProjectKey }, { adRoot }] = await Promise.all([import("../packs/plan/session.mjs"), import("../packs/project-key.mjs"), import("../ad-root.mjs")]);
    return resolveSession({ meta, root: adRoot(), project: packProjectKey(cwd, { create: false }), serverStart: SERVER_START }).session ?? own;
  } catch {
    return own;
  }
}
async function callTool(name, args, { meta = null } = {}) {
  // The work mode lives in ad's state folder, not the store: no scope needed.
  if (name === "memory_mode") {
    const cwd = process.env.CLAUDE_PROJECT_DIR || process.cwd();
    return (await import("../hooks/work-mode.mjs")).modeTool(args ?? {}, { cwd, session: await callingSession(cwd, meta) });
  }
  const s = await memoryScope();
  if (FLOWS_PACK?.isFlowTool(name)) {
    const h = await db();
    if (!h) throw new Error(storeUnavailable("better-sqlite3 not installed"));
    const { adRoot } = await import("../ad-root.mjs");
    return FLOWS_PACK.callFlowTool(h, name, args ?? {}, { root: adRoot(), cwd: s.dir ?? null });
  }
  if (CATALOG_PACK?.isCatalogTool(name)) return CATALOG_PACK.callCatalogTool(name, args ?? {}, { cwd: s.dir ?? null });
  // Record tools: memory/capture.mjs decides (an unbound server records nothing).
  if (RECORDERS[name]) return (await captureExplicit({ kind: RECORDERS[name], fields: args, scope: s, host: HOST, mode: CAPTURE })).message;
  // The session-end loop's tools (src/wrapup/tools.mjs): they write pending proposals and nothing else.
  if (name === "wrapup_brief" || name === "wrapup_submit") {
    if (s.kind !== "project" && s.kind !== "cross-project") return UNBOUND_TEXT;
    return (await import("../wrapup/tools.mjs")).callWrapupTool(name, args, { scope: s, host: HOST });
  }
  // The packs' tools (packs/<pack>/index.mjs `tools`): each runs in the bound project and takes the host's session id (the call's _meta on Codex, the server's env on Claude Code).
  const packTool = PACK_TOOL_ROWS.find((x) => x.item.def.name === name);
  if (packTool) {
    if (!s.dir) return s.kind === "collision" ? COLLISION_TEXT : UNBOUND_TEXT;
    return packTool.item.call(args ?? {}, { cwd: s.dir, env: process.env, meta, serverStart: SERVER_START, host: HOST });
  }
  if (name === "memory_stats" && s.kind !== "project" && s.kind !== "cross-project") return `scope: ${s.kind}${s.kind === "unbound" ? " (no project signal)" : ""}`;
  // Read-only, no store: the verify engine's files for the bound project.
  if (name === "verify_status") {
    const dir = s.dir || process.env.CLAUDE_PROJECT_DIR || process.cwd();
    return (await import("../verify/api.mjs")).verifyStatusTool(args ?? {}, { projectDir: dir });
  }
  // The engine as tools (S-VX): run and trust act only in the bound project (or a linked worktree of it).
  if (name === "verify_run" || name === "verify_trust") {
    if (!s.dir) return s.kind === "collision" ? COLLISION_TEXT : UNBOUND_TEXT;
    const api = await import("../verify/api.mjs");
    return name === "verify_run" ? api.verifyRunTool(args ?? {}, { projectDir: s.dir }) : api.verifyTrustTool(args ?? {}, { projectDir: s.dir });
  }
  if (name === "verify_plan") {
    const dir = s.dir || process.env.CLAUDE_PROJECT_DIR || process.cwd();
    try {
      return (await import("../verify/plan.mjs")).verifyPlanText(dir);
    } catch (e) {
      return `Verify plan unavailable for ${dir}: ${String(e?.message ?? e).split("\n")[0].slice(0, 200)}`;
    }
  }
  if (s.kind === "collision") return COLLISION_TEXT;
  if (s.kind !== "project" && s.kind !== "cross-project") return UNBOUND_TEXT;
  if (!(await db())) throw new Error(storeUnavailable("better-sqlite3 not installed"));
  SERVICE ??= createMemoryService({ scope: s, host: HOST, maxResults: MAX_RESULTS, maxTimeline: MAX_TIMELINE, maxIds: MAX_IDS });
  const svc = SERVICE;
  switch (name) {
    case "memory_search":
      return renderLearnings(await svc.search(args));
    case "memory_recent":
      return renderLearnings(await svc.recent(args));
    case "memory_files":
      return renderLearnings(await svc.files(args));
    case "memory_timeline":
      return renderTimeline(await svc.timeline(args));
    case "memory_get":
      return renderDetailed(await svc.get(args));
    case "memory_profile": {
      const profile = await svc.profile();
      if (!profile) return "(no user representation yet: not enough facts or learnings recorded)";
      return renderProfile(`${representationToMarkdown(profile, { neutralize: profileNeutralizer(profile) })}\n\n_(derived deterministically from ${profile.counts.facts} user fact(s) + ${profile.counts.learnings} learning(s))_`);
    }
    case "memory_stats": {
      // Counts for this project only: database-wide counts would describe other projects.
      const st = await svc.stats();
      if (!st) throw new Error(storeUnavailable("no database"));
      return `scope: ${s.kind === "cross-project" ? "every project (--allow-cross-project)" : `project (${s.source})`} | learnings: ${st.learnings}, user facts: ${st.facts}`;
    }
    case "user_facts_list":
      return renderFacts(await svc.userFacts());
    case "memory_feedback": {
      const { changed } = await svc.feedback({ id: args.id, verdict: args.verdict });
      return changed ? `recorded: learning ${args.id} → ${args.verdict}` : `No learning #${args.id} in this project.`;
    }
    default:
      throw new Error(`unknown tool: ${name}`);
  }
}

/* ------------------------------------------------------------------ */
/* Transport: one JSON-RPC message per line                            */
/* ------------------------------------------------------------------ */

const session = createSession();
const TOOL_LIST = [...toolsFor(CAPTURE), ...(FLOWS_PACK?.FLOW_TOOLS ?? []), ...(CATALOG_PACK?.CATALOG_TOOLS ?? [])];
const LISTED = HOST === "claude-code" && switchOn("guide.tools") ? withAlwaysLoad(TOOL_LIST, { packs: PACKS_ON }) : TOOL_LIST;
const ctx = { serverInfo, instructions: serverInstructions({ packs: PACKS_ON, catalog: CATALOG_PACK?.CATALOG_INSTRUCTIONS }), listTools: () => LISTED, callTool };
const MAX_LINE_CHARS = 1024 * 1024;
const pending = new Set();

function onLine(line) {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    msg = { parseError: true };
  }
  answer(msg);
}

function answer(msg) {
  const p = handle(session, msg, ctx)
    .then((response) => {
      if (response) process.stdout.write(JSON.stringify(response) + "\n");
    })
    .catch((err) => process.stderr.write(`[agent-daemon memory] ${err?.stack ?? err}\n`))
    .finally(() => pending.delete(p));
  pending.add(p);
}

// A request is small: a line over 1 MiB is dropped while it arrives (a parse error), never buffered whole.
const reader = createLineReader({ max: MAX_LINE_CHARS, onLine, onTooLong: () => answer({ parseError: true }) });
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => reader.write(chunk));
process.stdin.on("end", () => {
  reader.end();
  onClose();
});

// stdin ended: answer what is in flight (2 s at most), then exit.
async function onClose() {
  await Promise.race([Promise.allSettled([...pending]), new Promise((r) => setTimeout(r, 2000).unref())]);
  // Pipe writes are asynchronous (Windows): exit once every answer has left.
  process.stdout.write("", () => process.exit(0));
}
