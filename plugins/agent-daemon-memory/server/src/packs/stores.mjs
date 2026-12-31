// Every place the packs keep data, in one list, so export, purge, forget and the uninstall report all iterate the same thing.
// A new store is added here (and to store.mjs); a test enumerates the folders a full run creates and fails on one not listed.
//
//   <root>/memory/<store>/<projectKey>/...   the stores (records, hook-written logs or folders of copies)
//   <root>/memory/pack-agent.key             the agent-seal key (never exported)
//   <root>/memory/pack-settings.json         the user's sealed switches
//   <root>/memory/ledger-catalog.json        the catalog's record of its installs, one file for every project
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
import { catalogLedgerFile } from "../catalog/runtime/ledger.mjs";
import { forgetState } from "./evolve/state.mjs";
import { DIR_STORES, LOG_STORES, RECORD_STORES, StoreRefusal, listProjects, listRecords, readRecordChecked, walkInside } from "./store.mjs";
import { readAgentKey, AGENT_KEY_FILE } from "../security/agent-seal.mjs";

/** The pack each store belongs to (the list below is built from store.mjs's names, so a store cannot be left out of it). */
const PACK_OF = Object.freeze({ plans: "plan", handoffs: "handoff", map: "map", "skill-evals": "evolve", "skill-usage": "evolve", "catalog-usage": "catalog", "catalog-base": "catalog", "catalog-pending": "catalog", "catalog-outbox": "catalog" });

/** @type {ReadonlyArray<Readonly<{id: string, pack: string, kind: "records"|"log"|"dir", rel: string}>>} */
export const PACK_STORES = Object.freeze(
  [...Object.keys(RECORD_STORES).map((id) => ({ id, kind: "records" })), ...LOG_STORES.map((id) => ({ id, kind: "log" })), ...DIR_STORES.map((id) => ({ id, kind: "dir" }))].map((s) =>
    Object.freeze({ ...s, pack: PACK_OF[s.id] ?? "unknown", rel: `memory/${s.id}` })
  )
);

export const PACK_KEY_REL = `memory/${AGENT_KEY_FILE}`;

/**
 * The copies the key creator keeps beside a key it replaced (`wrapup.key.invalid.<ms>`, `pack-agent.key.invalid.<ms>`, next to the keys: the
 * unfinished start of a key, kept so no byte is lost). They are key material: never exported, reported by the uninstall, removed by a purge.
 */
const KEY_BACKUP_RE = /^(wrapup|pack-agent)\.key\.invalid\.\d+$/;
export const keyBackups = (root) => {
  try {
    return fs.readdirSync(path.join(root, "memory")).filter((n) => KEY_BACKUP_RE.test(n)).map((n) => `memory/${n}`);
  } catch {
    return [];
  }
};
export const PACK_SETTINGS_REL = "memory/pack-settings.json";
export const PACK_EPOCH_REL = "hooks/pack-settings-epoch.json";
/** Transient state the packs keep (the session-start markers, later the current-plan pointers): listed like the rest. */
export const PACK_STATE_REL = "state/packs";

const LEDGER_NAME = /^ledger-catalog\.json(\.bad-.+)?$/; // with the copies a writer set aside as unreadable

/** -> true when rows of this project left the record, false when it held none. Throws why they could not be taken out. */
function forgetLedgerRows(root, projectKey) {
  const file = catalogLedgerFile(root);
  let stat;
  try {
    stat = fs.lstatSync(file);
  } catch (e) {
    if (e.code === "ENOENT") return false;
    throw e;
  }
  if (guarded(root, ["memory"]).refused || !stat.isFile()) throw new Error("a link on the path");
  const text = fs.readFileSync(file, "utf8");
  let ledger;
  try {
    ledger = JSON.parse(text);
  } catch {
    if (!text.includes(projectKey)) return false;
    throw new Error("unreadable");
  }
  if (ledger?.schemaVersion > 2) throw new Error("from a newer version");
  const items = Array.isArray(ledger?.items) ? ledger.items : [];
  const kept = items.filter((r) => !(r?.locator?.scope === "project" && r.locator.key === projectKey));
  if (kept.length === items.length) return false;
  const next = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(next, `${JSON.stringify({ ...ledger, items: kept }, null, 2)}\n`, { mode: 0o600, flag: "wx" });
  try {
    fs.renameSync(next, file);
  } finally {
    fs.rmSync(next, { force: true });
  }
  return true;
}

/** Every store folder (exists or not) as { id, pack, kind, dir }. */
export const storeDirs = (root) => PACK_STORES.map((s) => ({ ...s, dir: path.join(root, ...s.rel.split("/")) }));

/** What an export must leave out (relative to the ad root): the stores, the key and the settings. Nothing the packs hold travels. */
export const exportExcluded = () => Object.freeze([...PACK_STORES.map((s) => s.rel), PACK_KEY_REL, PACK_SETTINGS_REL, PACK_EPOCH_REL, PACK_STATE_REL]);

/**
 * Is this path (absolute or relative to the root) one an export must leave out: a pack store folder, the key, the settings or their
 * epoch, or anything below one? Judged on the real location of the part that exists, so a link or `..` does not hide it.
 * The exports (memory/portability.mjs exportStore, learnings export) refuse a destination that is excluded: nothing the packs hold is
 * a place an export may write into or over.
 */
export function isExportExcluded(root, file) {
  // The real location of a path whose tail may not exist yet: the part that exists is resolved, and a dangling link on the way is
  // followed by hand (a few hops), so a link to a not-yet-made file inside a store does not hide it.
  const real = (p) => {
    const rest = [];
    let cur = path.resolve(p);
    let hops = 0;
    for (;;) {
      try {
        return path.join(fs.realpathSync.native(cur), ...rest.reverse());
      } catch {
        let link = null;
        try {
          if (fs.lstatSync(cur).isSymbolicLink() && hops++ < 8) link = path.resolve(path.dirname(cur), fs.readlinkSync(cur));
        } catch {
          link = null;
        }
        if (link) {
          cur = link;
          continue;
        }
        const up = path.dirname(cur);
        if (up === cur) return path.resolve(p);
        rest.push(path.basename(cur));
        cur = up;
      }
    }
  };
  const target = real(path.resolve(root, String(file)));
  const base = real(root);
  // a key backup (<key>.invalid.<ms> next to the keys) is excluded like the keys themselves, whether or not it exists yet
  const inMemory = path.relative(path.join(base, "memory"), target);
  if (KEY_BACKUP_RE.test(inMemory)) return true;
  return exportExcluded().some((rel) => {
    const ex = path.join(base, ...rel.split("/"));
    const r = path.relative(ex, target);
    // (`..x` is a name inside the store; only `..` itself, or `..` as the first segment, leaves it)
    return r === "" || (r !== ".." && !r.startsWith(`..${path.sep}`) && !path.isAbsolute(r));
  });
}

/** What exists now of the packs' data, relative to the root: for the uninstall report ("left in place") and `packs status`. */
export function uninstallLeftovers(root) {
  const out = [...keyBackups(root)];
  for (const rel of exportExcluded()) {
    try {
      fs.lstatSync(path.join(root, ...rel.split("/")));
      out.push(rel);
    } catch {
      // not there
    }
  }
  return out;
}

/**
 * Remove a path without following a link: a link is unlinked itself, a folder is removed whole. → true when gone.
 * `why`: filled with { code } (the system's reason: EBUSY, EPERM, ...) when it could not be removed.
 */
function removeTree(p, rm = fs.rmSync, why = {}) {
  let st;
  try {
    st = fs.lstatSync(p);
  } catch (e) {
    return e.code === "ENOENT";
  }
  try {
    if (st.isSymbolicLink() || st.isFile()) fs.unlinkSync(p);
    else rm(p, { recursive: true, force: true, maxRetries: 3, retryDelay: 20 });
  } catch (e) {
    why.code = e?.code ?? "error";
    return false;
  }
  try {
    fs.lstatSync(p);
    why.code = "still there";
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

/** Does this folder hold an entry with exactly this name (a link counts)? Unlike lstat, it does not match another case on a case-insensitive file system. */
function hasEntry(dir, name) {
  try {
    return fs.readdirSync(dir).includes(name);
  } catch {
    return false;
  }
}

/**
 * Forget one project: its folder in every store. The key and the settings are never touched. A store whose path runs through a link
 * (memory/ or the store folder itself) is refused and reported, never followed.
 * → { removed: [store ids that had a folder], failed: [store ids] }
 */
export function forgetProject(root, projectKey, { rm } = {}) {
  if (typeof projectKey !== "string" || !SEG.test(projectKey) || projectKey.includes("..")) throw new Error("forgetProject: bad project key");
  const removed = [];
  const failed = [];
  const reasons = {};
  for (const s of storeDirs(root)) {
    const g = guarded(root, ["memory", s.id]);
    if (g.refused) {
      if (hasEntry(s.dir, projectKey)) (failed.push(s.id), (reasons[s.id] = "a link on the path"));
      continue;
    }
    if (!g.dir) continue;
    const dir = path.join(g.dir, projectKey);
    // The folder's own name, exactly: on a case-insensitive file system `exists("Foo")` is also true for `foo`, another project's.
    if (!hasEntry(g.dir, projectKey)) continue;
    const why = {};
    if (removeTree(dir, rm, why)) removed.push(s.id);
    else (failed.push(s.id), (reasons[s.id] = why.code ?? "error"));
  }
  // The skill index for this project (state/packs/skill-index/<key>.json: skill names and trigger words; the usage log's scratch is keyed by
  // session, hashed, and goes at purge or after two days).
  const idx = guarded(root, ["state", "packs", "skill-index"]);
  if (idx.dir && hasEntry(idx.dir, `${projectKey}.json`)) {
    const why = {};
    if (removeTree(path.join(idx.dir, `${projectKey}.json`), rm, why)) removed.push("skill-index");
    else (failed.push("skill-index"), (reasons["skill-index"] = why.code ?? "error"));
  }
  // The guide's cached facts about this project (state/packs/guide/<key>.json: a count and the kinds of checks).
  const guide = guarded(root, ["state", "packs", "guide"]);
  if (guide.dir && hasEntry(guide.dir, `${projectKey}.json`)) {
    const why = {};
    if (removeTree(path.join(guide.dir, `${projectKey}.json`), rm, why)) removed.push("guide");
    else (failed.push("guide"), (reasons.guide = why.code ?? "error"));
  }
  // The names of the files its notes mention (state/packs/files/<key>.json).
  const files = guarded(root, ["state", "packs", "files"]);
  if (files.dir && hasEntry(files.dir, `${projectKey}.json`)) {
    const why = {};
    if (removeTree(path.join(files.dir, `${projectKey}.json`), rm, why)) removed.push("file-names");
    else (failed.push("file-names"), (reasons["file-names"] = why.code ?? "error"));
  }
  // The catalog's cached facts about this project and the user's profile for it (state/packs/catalog/<key>[.profile].json).
  const facts = guarded(root, ["state", "packs", "catalog"]);
  const names = [`${projectKey}.json`, `${projectKey}.profile.json`];
  if (facts.refused) {
    if (names.some((n) => hasEntry(path.join(root, "state", "packs", "catalog"), n))) (failed.push("catalog-facts"), (reasons["catalog-facts"] = "a link on the path"));
  } else if (facts.dir) {
    for (const name of names.filter((n) => hasEntry(facts.dir, n))) {
      const why = {};
      const gone = removeTree(path.join(facts.dir, name), rm, why);
      const list = gone ? removed : failed;
      if (!list.includes("catalog-facts")) list.push("catalog-facts");
      if (!gone) reasons["catalog-facts"] = why.code ?? "error";
    }
  }
  try {
    if (forgetLedgerRows(root, projectKey)) removed.push("catalog-ledger");
  } catch (e) {
    failed.push("catalog-ledger");
    reasons["catalog-ledger"] = e.code ?? e.message;
  }
  // The usage log's per-session scratch that belongs to this project (turn counter, prompt hashes).
  if (forgetState(root, projectKey) > 0) removed.push("skill-log-scratch");
  return { removed, failed, reasons };
}

/**
 * Forget a project under every key it is known by (its slug and its id: a pack may use either): its folder in every store.
 * Keys that cannot be a folder name are skipped. → { removed: [store ids], failed: [store ids], reasons: {store id: why} } (merged over the keys)
 */
export function forgetProjectKeys(root, keys, opts = {}) {
  const removed = new Set();
  const failed = new Set();
  const reasons = {};
  for (const key of new Set((Array.isArray(keys) ? keys : []).filter((k) => typeof k === "string" && SEG.test(k) && !k.includes("..")))) {
    const r = forgetProject(root, key, opts);
    r.removed.forEach((id) => removed.add(id));
    r.failed.forEach((id) => failed.add(id));
    Object.assign(reasons, r.reasons);
  }
  return { removed: [...removed], failed: [...failed], reasons };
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
 * → { removed: [ids], failed: [ids], keyRemoved: boolean, keyKept: null | "records remain" | "not asked" | "key gone, records remain", recordsLeft: number }
 */
export function purgeAll(root, { key = true, settings = false, rm, beforeKeyDelete, afterKeyDelete } = {}) {
  const removed = [];
  const failed = [];
  const reasons = {};
  const mem = guarded(root, ["memory"]);
  const removeStores = () => {
    for (const s of storeDirs(root)) {
      if (mem.refused) {
        if (exists(s.dir) && !failed.includes(s.id)) (failed.push(s.id), (reasons[s.id] = "a link on the path"));
        continue;
      }
      if (!mem.dir) continue;
      const dir = path.join(mem.dir, s.id);
      if (!exists(dir)) continue;
      const why = {};
      if (removeTree(dir, rm, why)) {
        if (!removed.includes(s.id)) removed.push(s.id);
      } else if (!failed.includes(s.id)) (failed.push(s.id), (reasons[s.id] = why.code ?? "error"));
    }
  };
  removeStores();
  if (mem.refused) {
    if (exists(catalogLedgerFile(root))) (failed.push("catalog-ledger"), (reasons["catalog-ledger"] = "a link on the path"));
  } else if (mem.dir) {
    for (const name of fs.readdirSync(mem.dir).filter((n) => LEDGER_NAME.test(n))) {
      const why = {};
      const list = removeTree(path.join(mem.dir, name), rm, why) ? removed : failed;
      if (!list.includes("catalog-ledger")) list.push("catalog-ledger");
      if (list === failed) reasons["catalog-ledger"] = why.code ?? "error";
    }
  }
  // The key creator's backups of an unfinished key go with a purge that asks for the key (they are key material and no key by themselves).
  if (key && mem.dir) {
    for (const rel of keyBackups(root)) removeTree(path.join(root, ...rel.split("/")), rm);
  }
  let keyRemoved = false;
  let keyKept = null;
  let recordsLeft = 0;
  if (!key) keyKept = "not asked";
  else if (failed.length || mem.refused) keyKept = "records remain";
  else if (mem.dir) {
    // No lock. The records go first, then the key (only when none is left); a record written meanwhile is checked afterwards: the writers
    // read a record back against the current key and seal it again when the key changed (store.mjs writeRecord), and what still does not
    // verify once the key is gone is removed here, so no record is left without its key.
    if (recordsRemain(root)) keyKept = "records remain";
    else {
      beforeKeyDelete?.();
      keyRemoved = removeTree(path.join(mem.dir, AGENT_KEY_FILE), rm);
      afterKeyDelete?.();
      if (keyRemoved && recordsRemain(root) && !storeIntegrity(root).ok) {
        removeStores();
        // The key is gone; if a record that no longer verifies could not be removed, say so (a later purge or forget removes it).
        const left = storeIntegrity(root);
        if (!left.ok && left.total > 0) {
          keyKept = "key gone, records remain";
          recordsLeft = left.failed;
        }
      }
    }
  }
  if (settings) {
    const set = guarded(root, ["memory"]);
    if (set.dir) removeTree(path.join(set.dir, PACK_SETTINGS_REL.split("/")[1]), rm);
    const hk = guarded(root, ["hooks"]);
    if (hk.dir) removeTree(path.join(hk.dir, PACK_EPOCH_REL.split("/")[1]), rm);
  }
  // The usage log's per-session scratch (prompt hashes, a snippet) goes with any purge, the key or not: it is data about prompts.
  const scratch = guarded(root, ["state", "packs"]);
  if (scratch.dir) removeTree(path.join(scratch.dir, "skill-log"), rm);
  // So does what the catalog cached about the user's projects.
  if (scratch.dir) removeTree(path.join(scratch.dir, "catalog"), rm);
  // The packs' transient state (the session-start markers): gone with the rest.
  if (key) {
    const st = guarded(root, ["state"]);
    if (st.dir) removeTree(path.join(st.dir, "packs"), rm);
  }
  return { removed, failed, reasons, keyRemoved, keyKept, recordsLeft };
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
