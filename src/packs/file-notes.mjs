// The saved notes about a file, shown to the agent when it opens, changes, moves or deletes that file: the plugin's `tool.before` row
// (hooks/step-table.mjs), Claude Code only. Text beside the call, never a decision: nothing is blocked, asked or changed.
//
// tool.before runs before every edit and shell command, so it never opens the memory store to find out that there is nothing to say:
//
//   names    <ad root>/state/packs/files/<project key>.json   {"v": 1, "files": ["src/legacy-sync.mjs", "deploy.sh"]}
//            only the names of files the project's notes mention, written by the memory server shortly after it starts (file-notes-index.mjs)
//
// Only when the call names one of them is the store opened, and the text comes from there: a note that was forgotten, replaced or is
// waiting for a review since the list was written is not shown. A file speaks once per session (and once per subagent, which has not seen
// what the session saw); again after four hours, when a compaction has most likely dropped it. Anything that throws shows nothing.

import path from "node:path";
import { adRoot } from "../ad-root.mjs";
import { cleanName, filesNamed, inFolder, pathWords, sameFile } from "./file-names.mjs";
import { readProjectKey } from "./project-key-read.mjs";
import { packSetting } from "./settings.mjs";
import { readTextInside } from "./store.mjs";

export const FILES_DIR = Object.freeze(["state", "packs", "files"]);
export const FILES_MAX_BYTES = 64 * 1024;
export const FILES_AGAIN_MS = 4 * 60 * 60 * 1000;
export const FILES_MAX_NOTES = 3;
export const FILE_TOOLS = Object.freeze(["Read", "Write", "Edit", "MultiEdit", "NotebookEdit"]);
export const SHELL_TOOLS = Object.freeze(["Bash", "PowerShell"]);
/** A command that takes files away: a folder in it stands for the files in it. */
const TAKES_AWAY = /(?:^|[\s;&|(])(?:rm|rmdir|mv|unlink|shred|del|erase|rd|move|Remove-Item|Move-Item|ri|mi)(?:\.exe)?\s/i;

/** The names in a project's list, or []. */
export function readFileNames({ root, key }) {
  if (!key) return [];
  const r = readTextInside(root, [...FILES_DIR], `${key}.json`, { maxBytes: FILES_MAX_BYTES });
  if (!r.ok) return [];
  try {
    const v = JSON.parse(r.text);
    return v?.v === 1 && Array.isArray(v.files) ? v.files.filter((f) => typeof f === "string" && f) : [];
  } catch {
    return [];
  }
}

/** A path from a call, relative to the project; null when it is a full path outside it. */
export function inProject(raw, dir, { ignoreCase = false } = {}) {
  const p = cleanName(raw);
  if (!p || p.startsWith("~")) return null;
  if (!p.startsWith("/") && !/^[A-Za-z]:\//.test(p)) return p;
  const base = cleanName(dir).replace(/\/+$/, "");
  const [a, b] = ignoreCase ? [p.toLowerCase(), base.toLowerCase()] : [p, base];
  return a.startsWith(`${b}/`) ? p.slice(base.length + 1) : null;
}

/** Which of `names` does this call touch? In the order of the list. */
export function touchedNames(input, names, { dir, ignoreCase = process.platform === "win32" } = {}) {
  const tool = String(input?.tool_name ?? "");
  const args = input?.tool_input ?? {};
  const rel = (list) => list.map((p) => inProject(p, dir, { ignoreCase })).filter(Boolean);
  let files = [];
  let folders = [];
  if (FILE_TOOLS.includes(tool)) files = rel([args.file_path ?? args.notebook_path].filter((p) => typeof p === "string" && p));
  else if (SHELL_TOOLS.includes(tool) && typeof args.command === "string") {
    files = rel(filesNamed(args.command));
    if (TAKES_AWAY.test(args.command)) folders = rel(pathWords(args.command));
  }
  if (!files.length && !folders.length) return [];
  return names.filter((n) => files.some((f) => sameFile(f, n, { ignoreCase })) || folders.some((d) => inFolder(d, n)));
}

/** The block for one call, or null. */
export async function fileNotesText(input, { dir, env = process.env, now = Date.now() } = {}) {
  if (!dir || !input || packSetting("guide.files", { env }) === "off") return null;
  const key = readProjectKey(dir, { env });
  const names = readFileNames({ root: adRoot({ env }), key });
  if (!names.length) return null;
  const hit = touchedNames(input, names, { dir });
  if (!hit.length) return null;

  const session = typeof input.session_id === "string" ? input.session_id : null;
  const agent = typeof input.agent_id === "string" ? input.agent_id : "";
  const { claimDelivery } = await import("../memory/recall-deliver.mjs");
  const fresh = hit.filter((n) => claimDelivery({ session, event: "tool.before", what: `${agent}\0${n}` }, { now, windowMs: FILES_AGAIN_MS }));
  if (!fresh.length) return null;

  const { hookProjectKeys } = await import("../memory/scope.mjs");
  const keys = await hookProjectKeys(dir).catch(() => []);
  if (!keys.length) return null;
  const { db } = await import("../memory/episodic.mjs");
  const handle = await db().catch(() => null);
  if (!handle) return null;
  const { isProjectId } = await import("../memory/projects.mjs");
  const { promptRecallAllowed, recallMode } = await import("../memory/recall-mode.mjs");
  if (!promptRecallAllowed(recallMode(handle, keys.find(isProjectId) ?? null))) return null;

  const { recallRows } = await import("../memory/recall.mjs");
  const { indexNotes, supersededNotes } = await import("../memory/recall-rank.mjs");
  const words = [...new Set(fresh.flatMap((n) => n.split(/[^A-Za-z0-9]+/)).filter((w) => w.length > 1))].slice(0, 24);
  const rows = recallRows(handle, keys, { now, ftsQuery: words.map((w) => `"${w}"`).join(" OR ") || null });
  const { injectedThisSession } = await import("../query-retrieve.mjs");
  const seen = agent ? new Set() : injectedThisSession(handle, session, { surface: "file-notes" });
  const about = rows.filter((r) => !seen.has(r.id) && filesNamed(r.text).some((n) => fresh.includes(n)));
  if (!about.length) return null;
  // As at session start: a replaced note is left out only where its replacement is shown.
  const ids = new Set(about.map((r) => r.id));
  const replaced = supersededNotes(indexNotes(rows), { only: ids, by: ids });
  const notes = about
    .filter((r) => !replaced.has(r.id))
    .sort((a, b) => Number(b.own) - Number(a.own) || String(b.created).localeCompare(String(a.created)))
    .slice(0, FILES_MAX_NOTES);
  const { renderFileNotes } = await import("../memory/recall-render.mjs");
  const { PRODUCT } = await import("../product.mjs");
  const block = renderFileNotes({ notes, files: fresh, product: PRODUCT.displayName, now });
  if (!block) return null;
  try {
    const { markRetrieved } = await import("../memory/episodic.mjs");
    await markRetrieved(block.ids);
    const { recordInjections } = await import("../memory/metrics.mjs");
    const { hostId } = await import("../memory/host-ids.mjs");
    if (session && !agent) recordInjections(handle, { captureRef: session, keys, ids: block.ids, surface: "file-notes", host: hostId("claude") });
  } catch {
    // counters only
  }
  return block.text;
}

/** The row: adds the block to what the call's earlier rows said. A denied call gets nothing. */
export async function fileNotesStep(ctx) {
  const { call, log, projectDir } = ctx;
  if (!call.input || call.out?.hookSpecificOutput?.permissionDecision) return;
  try {
    const text = await fileNotesText(call.input, { dir: projectDir(call.input, call.host) });
    if (!text) return;
    const said = call.out?.hookSpecificOutput?.additionalContext;
    call.out = { ...(call.out ?? {}), hookSpecificOutput: { hookEventName: "PreToolUse", ...(call.out?.hookSpecificOutput ?? {}), additionalContext: said ? `${said}\n\n${text}` : text } };
  } catch (err) {
    await log(`the notes about a file could not be shown: ${err?.message ?? err}`);
  }
}
