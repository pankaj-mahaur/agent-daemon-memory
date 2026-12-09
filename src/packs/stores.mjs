// Every place the packs keep data, in one list, so export, purge, forget and the uninstall report all iterate the same thing.
// A new store is added here (and to store.mjs); a test enumerates the folders a full run creates and fails on one not listed.
//
//   <root>/memory/<store>/<projectKey>/...   the stores (records or hook-written logs)
//   <root>/memory/pack-agent.key             the agent-seal key (never exported)
//   <root>/memory/pack-settings.json         the user's sealed switches
//   <root>/hooks/pack-settings-epoch.json    the sealed counter the settings carry
//
// Rules this module keeps:
//   export    none of it travels: stores, key and settings are all excluded (exportExcluded)
//   forget    one project's folder in every store; never the key, never the settings
//   purge     every store; the key goes only together with the records (when any record could not be removed, the key stays:
//             a key kept without its records harms nothing, records kept without their key read as "integrity failed")
//   uninstall data is left in place and reported (uninstallLeftovers); the user purges it with `packs purge` when they choose
// Node built-ins only.

import fs from "node:fs";
import path from "node:path";
import { LOG_STORES, RECORD_STORES, StoreRefusal, listProjects, listRecords, readRecordChecked, walkInside } from "./store.mjs";
import { readAgentKey, AGENT_KEY_FILE } from "../security/agent-seal.mjs";

/** The pack each store belongs to (the list below is built from store.mjs's names, so a store cannot be left out of it). */
const PACK_OF = Object.freeze({ plans: "plan", handoffs: "handoff", map: "map", "skill-evals": "evolve", "skill-usage": "evolve" });

/** @type {ReadonlyArray<Readonly<{id: string, pack: string, kind: "records"|"log", rel: string}>>} */
export const PACK_STORES = Object.freeze(
  [...Object.keys(RECORD_STORES).map((id) => ({ id, kind: "records" })), ...LOG_STORES.map((id) => ({ id, kind: "log" }))].map((s) =>
    Object.freeze({ ...s, pack: PACK_OF[s.id] ?? "unknown", rel: `memory/${s.id}` })
  )
);

export const PACK_KEY_REL = `memory/${AGENT_KEY_FILE}`;
export const PACK_SETTINGS_REL = "memory/pack-settings.json";
export const PACK_EPOCH_REL = "hooks/pack-settings-epoch.json";

/** Every store folder (exists or not) as { id, pack, kind, dir }. */
export const storeDirs = (root) => PACK_STORES.map((s) => ({ ...s, dir: path.join(root, ...s.rel.split("/")) }));

/** What an export must leave out (relative to the ad root): the stores, the key and the settings. Nothing the packs hold travels. */
export const exportExcluded = () => Object.freeze([...PACK_STORES.map((s) => s.rel), PACK_KEY_REL, PACK_SETTINGS_REL, PACK_EPOCH_REL]);

/**
 * Is this path (absolute or relative to the root) one an export must leave out: a pack store folder, the key, the settings or their
 * epoch, or anything below one? Judged on the real location of the part that exists, so a link or `..` does not hide it.
 * The exports (memory/portability.mjs exportStore, learnings export) refuse a destination that is excluded: nothing the packs hold is
 * a place an export may write into or over.
 */
export function isExportExcluded(root, file) {
  const real = (p) => {
    const rest = [];
    let cur = path.resolve(p);
    for (;;) {
      try {
        return path.join(fs.realpathSync.native(cur), ...rest.reverse());
      } catch {
        const up = path.dirname(cur);
        if (up === cur) return path.resolve(p);
        rest.push(path.basename(cur));
        cur = up;
      }
    }
  };
  const target = real(path.resolve(root, String(file)));
  const base = real(root);
  return exportExcluded().some((rel) => {
    const ex = path.join(base, ...rel.split("/"));
    const r = path.relative(ex, target);
    return r === "" || (!r.startsWith("..") && !path.isAbsolute(r));
  });
}

/** What exists now of the packs' data, relative to the root: for the uninstall report ("left in place") and `packs status`. */
export function uninstallLeftovers(root) {
  const out = [];
  for (const rel of [...PACK_STORES.map((s) => s.rel), PACK_KEY_REL, PACK_SETTINGS_REL, PACK_EPOCH_REL]) {
    try {
      fs.lstatSync(path.join(root, ...rel.split("/")));
      out.push(rel);
    } catch {
      // not there
    }
  }
  return out;
}

/** Remove a path without following a link: a link is unlinked itself, a folder is removed whole. → true when gone */
function removeTree(p, rm = fs.rmSync) {
  let st;
  try {
    st = fs.lstatSync(p);
  } catch (e) {
    return e.code === "ENOENT";
  }
  try {
    if (st.isSymbolicLink() || st.isFile()) fs.unlinkSync(p);
    else rm(p, { recursive: true, force: true, maxRetries: 3, retryDelay: 20 });
  } catch {
    return false;
  }
  try {
    fs.lstatSync(p);
    return false;
  } catch {
    return true;
  }
}

const SEG = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

/**
 * The real folder that holds `segs` below the root, walked link by link (a link anywhere refuses), or why not:
 * { dir } | { dir: null } (absent) | { refused: true }. Deleting only ever happens inside a folder this returned.
 */
function guarded(root, segs) {
  try {
    return { dir: walkInside(root, segs) };
  } catch (e) {
    if (e instanceof StoreRefusal) return { refused: true };
    throw e;
  }
}
const exists = (p) => {
  try {
    fs.lstatSync(p);
    return true;
  } catch {
    return false;
  }
};

/**
 * Forget one project: its folder in every store. The key and the settings are never touched. A store whose path runs through a link
 * (memory/ or the store folder itself) is refused and reported, never followed.
 * → { removed: [store ids that had a folder], failed: [store ids] }
 */
export function forgetProject(root, projectKey, { rm } = {}) {
  if (typeof projectKey !== "string" || !SEG.test(projectKey) || projectKey.includes("..")) throw new Error("forgetProject: bad project key");
  const removed = [];
  const failed = [];
  for (const s of storeDirs(root)) {
    const g = guarded(root, ["memory", s.id]);
    if (g.refused) {
      if (exists(path.join(s.dir, projectKey))) failed.push(s.id);
      continue;
    }
    if (!g.dir) continue;
    const dir = path.join(g.dir, projectKey);
    if (!exists(dir)) continue;
    (removeTree(dir, rm) ? removed : failed).push(s.id);
  }
  return { removed, failed };
}

/**
 * Forget a project under every key it is known by (its slug and its id: a pack may use either): its folder in every store.
 * Keys that cannot be a folder name are skipped. → { removed: [store ids], failed: [store ids] } (merged over the keys)
 */
export function forgetProjectKeys(root, keys, opts = {}) {
  const removed = new Set();
  const failed = new Set();
  for (const key of new Set((Array.isArray(keys) ? keys : []).filter((k) => typeof k === "string" && SEG.test(k) && !k.includes("..")))) {
    const r = forgetProject(root, key, opts);
    r.removed.forEach((id) => removed.add(id));
    r.failed.forEach((id) => failed.add(id));
  }
  return { removed: [...removed], failed: [...failed] };
}

/** Does any store still hold something (a project folder with an entry in it, a log, or a path that could not be checked)? */
export function recordsRemain(root) {
  const mem = guarded(root, ["memory"]);
  if (mem.refused) return storeDirs(root).some((s) => exists(s.dir));
  if (!mem.dir) return false;
  for (const s of storeDirs(root)) {
    const dir = path.join(mem.dir, s.id);
    let st = null;
    try {
      st = fs.lstatSync(dir);
    } catch {
      continue;
    }
    if (st.isSymbolicLink() || !st.isDirectory()) return true; // something is there that was not removed
    try {
      if (fs.readdirSync(dir).length) return true;
    } catch {
      return true;
    }
  }
  return false;
}

/**
 * Purge everything the packs keep: every store; then the key only when no record remains. The settings and their epoch go too when
 * `settings` is set. The key is never deleted on its own and never while a record could not be removed. Nothing is removed through a
 * link: memory/ is walked first, and a store folder that is itself a link is unlinked, not followed.
 * → { removed: [ids], failed: [ids], keyRemoved: boolean, keyKept: null | "records remain" | "not asked" }
 */
export function purgeAll(root, { key = true, settings = false, rm } = {}) {
  const removed = [];
  const failed = [];
  const mem = guarded(root, ["memory"]);
  for (const s of storeDirs(root)) {
    if (mem.refused) {
      if (exists(s.dir)) failed.push(s.id);
      continue;
    }
    if (!mem.dir) continue;
    const dir = path.join(mem.dir, s.id);
    if (!exists(dir)) continue;
    (removeTree(dir, rm) ? removed : failed).push(s.id);
  }
  let keyRemoved = false;
  let keyKept = null;
  if (!key) keyKept = "not asked";
  else if (failed.length || mem.refused || recordsRemain(root)) keyKept = "records remain";
  else if (mem.dir) keyRemoved = removeTree(path.join(mem.dir, AGENT_KEY_FILE), rm);
  if (settings) {
    const set = guarded(root, ["memory"]);
    if (set.dir) removeTree(path.join(set.dir, PACK_SETTINGS_REL.split("/")[1]), rm);
    const hk = guarded(root, ["hooks"]);
    if (hk.dir) removeTree(path.join(hk.dir, PACK_EPOCH_REL.split("/")[1]), rm);
  }
  return { removed, failed, keyRemoved, keyKept };
}

/**
 * Can the stored records still be verified with the key now in place? The check a doctor or a reader runs when something reads as absent
 * that should be there.
 *   { ok: true, status: "ok" | "empty", total, failed: 0 }
 *   { ok: false, status: "integrity-failed", message: "integrity failed, key changed", ... }  no record verifies (the key was replaced
 *       or removed, or every record was altered)
 *   { ok: false, status: "partial", message: "N of M records failed verification", ... }       some do (altered or damaged files)
 * It reads; it never creates the key and never deletes anything.
 */
export function storeIntegrity(root) {
  let total = 0;
  let failed = 0;
  for (const s of PACK_STORES) {
    if (s.kind !== "records") continue;
    for (const project of listProjects(root, s.id)) {
      for (const name of listRecords(root, s.id, project, { limit: 5000 })) {
        total++;
        if (!readRecordChecked(root, s.id, project, name).ok) failed++;
      }
    }
  }
  const keyPresent = readAgentKey(root) !== null;
  if (total === 0) return { ok: true, status: "empty", total, failed, keyPresent };
  if (failed === 0) return { ok: true, status: "ok", total, failed, keyPresent };
  if (failed === total) return { ok: false, status: "integrity-failed", message: "integrity failed, key changed", total, failed, keyPresent };
  return { ok: false, status: "partial", message: `${failed} of ${total} records failed verification`, total, failed, keyPresent };
}
