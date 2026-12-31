// The saved notes about a file, shown to the agent when it opens, changes, moves or deletes that file: the plugin's `tool.before` row
// (hooks/step-table.mjs), Claude Code only. Text beside the call, never a decision: nothing is blocked, asked or changed.
//
// tool.before runs before every edit, read and shell command, so it never opens the memory store to find out that there is nothing to say:
//
//   names    <ad root>/state/packs/files/<project key>.json   {"v": 1, "files": ["src/legacy-sync.mjs", "deploy.sh"]}
//            only the names of files the project's notes mention, written by the memory server shortly after it starts (file-notes-index.mjs)
//
// Only when the call touches one of them (touched-files.mjs) is the store opened, and the text comes from there: a note that was forgotten,
// replaced or is waiting for a review since the list was written is not shown. A note is said once per session (and once per subagent, which
// has not seen what the session saw), again after a compaction. What did not fit comes with the next call. Anything that throws shows nothing.

import os from "node:os";
import { adRoot } from "../ad-root.mjs";
import { filesNamed, inFolder, sameFile } from "./file-names.mjs";
import { readProjectKey } from "./project-key-read.mjs";
import { packSetting } from "./settings.mjs";
import { readTextInside } from "./store.mjs";
import { foldsCase, projectTops, touchedFiles } from "./touched-files.mjs";

export const FILES_DIR = Object.freeze(["state", "packs", "files"]);
export const FILES_MAX_BYTES = 64 * 1024;
export const FILES_MAX_NOTES = 3;
/** The marker hooks/core/session-start.mjs leaves when the host compacted a session: what was said before is gone from its context. */
export const COMPACTED = "session.compacted";
const MAX_WORDS = 24;
const DAY = 24 * 60 * 60 * 1000;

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

/** Which of `names` does this call touch? In the order of the list. */
export async function touchedNames(input, names, { dir, platform = process.platform, home = os.homedir() } = {}) {
  const ignoreCase = foldsCase(platform);
  const mentions = (text) => {
    const t = text.toLowerCase();
    return names.some((n) => t.includes(n.slice(n.lastIndexOf("/") + 1).toLowerCase()));
  };
  const { files, folders } = await touchedFiles(input, { dir, mentions, platform, home });
  if (!files.length && !folders.length) return [];
  return names.filter((n) => files.some((f) => sameFile(f, n, { ignoreCase })) || folders.some((d) => inFolder(d, n, { ignoreCase })));
}

/** The block for one call, or null. */
export async function fileNotesText(input, { dir, env = process.env, now = Date.now() } = {}) {
  if (!dir || !input || packSetting("guide.files", { env }) === "off") return null;
  const root = adRoot({ env });
  const names = readFileNames({ root, key: readProjectKey(dir, { env }) });
  if (!names.length) return null;
  const hit = await touchedNames(input, names, { dir });
  if (!hit.length) return null;

  // What this session was told since it started or was last compacted. Two kinds of marker: a note that was shown, and a file with nothing
  // left to say, so touching it again costs no look at the store.
  const session = typeof input.session_id === "string" ? input.session_id : null;
  const agent = typeof input.agent_id === "string" ? input.agent_id : "";
  const { claimDelivery, deliveredAt } = await import("../memory/recall-deliver.mjs");
  const compacted = deliveredAt({ session, event: COMPACTED }, { root }) ?? 0;
  const marker = (what) => ({ session, event: "tool.before", what: `${agent}\0${what}` });
  const said = (what) => {
    const at = deliveredAt(marker(what), { root });
    return at !== null && at > compacted && now - at < DAY;
  };
  const say = (what) => claimDelivery(marker(what), { root, now, windowMs: Math.min(DAY, Math.max(0, now - compacted)) });
  const open = hit.filter((n) => !said(`file ${n}`));
  if (!open.length) return null;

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
  // In a very large store the rows are looked up by the names' words: the files whose words fit in one query now, the others with a later call.
  const words = new Set();
  const touched = new Set();
  for (const n of open) {
    const own = n.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1);
    if (touched.size && new Set([...words, ...own]).size > MAX_WORDS) continue;
    for (const w of own.slice(-MAX_WORDS)) words.add(w);
    touched.add(n);
  }
  const { noteLine, renderFileNotes } = await import("../memory/recall-render.mjs");
  const reads = { tops: projectTops(dir), ignoreCase: foldsCase() };
  const rows = recallRows(handle, keys, { now, ftsQuery: [...words].map((w) => `"${w}"`).join(" OR ") || null }).map((r) => ({ ...r, files: filesNamed(r.text, reads) }));
  // A note whose text is withheld (it holds a secret, or reads like an order) takes no place.
  const shows = (r) => noteLine(r, { now }) !== null;
  const about = rows.filter((r) => r.files.some((n) => touched.has(n)) && shows(r));
  if (!about.length) return null;
  const notes = await current(rows, about, { shows, skip: (r) => said(`note ${r.id}`) });
  const { PRODUCT } = await import("../product.mjs");
  const block = notes.length
    ? renderFileNotes({ notes: notes.slice(0, FILES_MAX_NOTES), filesOf: (r) => r.files.filter((n) => touched.has(n)), product: PRODUCT.displayName, now })
    : null;
  // Claimed only now, for what is about to be shown: of two calls at the same moment one shows a note.
  const mine = block ? block.ids.filter((id) => say(`note ${id}`)) : [];
  if (!notes.some((r) => !mine.includes(r.id))) for (const n of [...touched].slice(0, 50)) say(`file ${n}`);
  if (!mine.length) return null;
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

/**
 * The notes to show for `about`: the user's own words first, then the newest. A note replaced by a newer one about the same touched file is
 * left out. Replaced by one that names another file (the two share a third), it stays, with the newer one after it, said before or not: which of
 * the two still holds for this file is for the reader. `skip`: a note this session has.
 */
async function current(rows, about, { shows, skip }) {
  const { indexNotes, supersededNotes } = await import("../memory/recall-rank.mjs");
  const files = new Set(about.flatMap((r) => r.files));
  const family = new Map(rows.filter((r) => r.files.some((n) => files.has(n)) && shows(r)).map((r) => [r.id, r]));
  const ids = new Set(about.map((r) => r.id));
  const replaced = supersededNotes(indexNotes(rows), { only: ids, by: new Set(family.keys()) });
  const out = new Map();
  for (const r of [...about].sort((a, b) => Number(b.own) - Number(a.own) || String(b.created).localeCompare(String(a.created)))) {
    const by = replaced.get(r.id)?.by;
    if (ids.has(by) || skip(r)) continue;
    out.set(r.id, r);
    if (by !== undefined) out.set(by, family.get(by));
  }
  return [...out.values()];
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
