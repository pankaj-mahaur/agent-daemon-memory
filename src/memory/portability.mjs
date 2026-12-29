// The store's portability (API v2, V5): a project-scoped copy of the store (exportStore), what
// a copy holds (inspect), and merging a copy into this store (importStore). Only the memory's
// part lives here: the SQLite snapshot, its scoping, the content hashes and the merge. ad's
// bundle (archive, manifest, machine-path tokens, registry mapping, rollback journal) stays ad's.
//
//   exportStore  VACUUM INTO dest, then on the copy only: FTS, triggers, views and indexes
//                dropped; excluded tables dropped (schema_version kept: the copy's version);
//                rows of other projects deleted; unshared notes (provisional, hidden) dropped
//   inspect      read-only: schema version, row counts, and what this store would refuse
//   importStore  token-gated; refuses a newer schema and a copy with parts this store
//                doesn't make; every note arrives pending (or quarantined) and re-screened,
//                its hashes recomputed here; a dry run rolls everything back

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { openDatabase } from "./driver.mjs";
import { TABLES, isShadowTable, tableByName } from "./tables.mjs";
import { SCHEMA_VERSION, open as openStore, scopedContentHash, learningContentHash, normKey } from "./sqlite.mjs";
import { projectSlug } from "./episodic.mjs";
import { screenLearning } from "../digest/sanitize.mjs";
import { findSecrets } from "../security/secret-patterns.mjs";
import { ulid } from "../ids.mjs";

const EXPORTED = new Set(TABLES.filter((t) => t.export !== "exclude").map((t) => t.name));
const KEPT = new Set([...EXPORTED, "schema_version"]);
const NEVER_TRAVEL = { user_facts: new Set(["projects", "project_ids", "promoted_at"]) };
const EXPORT_ONLY = { user_facts: new Set(["export_project"]) };

// What a copy may hold before inspect refuses it (the import reads it whole, before it takes
// the store's write lock). Exported for tests.
export const IMPORT_LIMITS = { bytes: 256 * 1024 * 1024, rows: 200_000, text: 64 * 1024 };
// Columns whose length is capped: every note-like text a row carries.
const CAPPED = ["text", "evidence", "tags", "title", "description", "diff", "body", "resolution_note"];
// Notes that never travel: unshared (provisional, hidden), held for a secret or an injection
// (quarantined), turned down (rejected), or that the user asked to forget.
const NOT_TRAVELLING = "'provisional', 'hidden', 'quarantined', 'rejected', 'forget-requested'";

const fail = (code, message) => Object.assign(new Error(message), { code });
const cols = (db, t) => db.prepare(`PRAGMA table_info("${t}")`).all().map((c) => c.name);
const hasTable = (db, t) => Boolean(db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = ?").get(t));
const versionOf = (db) => {
  try {
    const v = db.prepare("SELECT MAX(version) AS v FROM schema_version").get()?.v;
    if (v == null) return null;
    const n = typeof v === "number" || typeof v === "bigint" ? Number(v) : /^\d+$/.test(String(v).trim()) ? Number(v) : NaN;
    return Number.isSafeInteger(n) ? n : NaN;
  } catch {
    return null;
  }
};

/** A store file opened only to read (no trusted schema, no mmap, query only). */
async function openReadOnly(file) {
  const db = await openDatabase(file, { readonly: true });
  if (!db) throw fail("NO_DRIVER", "no SQLite driver could open the file");
  db.exec("PRAGMA trusted_schema = OFF");
  db.exec("PRAGMA query_only = ON");
  return db;
}

// This store's own columns per table (a fresh store, made and removed in a temp folder).
let ownColumns = null;
async function columnsOfThisVersion() {
  if (ownColumns) return ownColumns;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "adm-schema-"));
  const out = new Map();
  try {
    const s = await openStore({ dbPath: path.join(dir, "schema.db"), noMigrate: false });
    if (!s) throw fail("NO_DRIVER", "no SQLite driver");
    try {
      for (const { name } of s.raw.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all()) out.set(name, new Set(cols(s.raw, name)));
    } finally {
      await s.close?.();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
  ownColumns = out;
  return out;
}

// Notes that never travel (NOT_TRAVELLING) never leave this machine, nor the rows that point at them.
function dropUnshared(db) {
  if (hasTable(db, "user_facts") && cols(db, "user_facts").includes("status")) db.exec(`DELETE FROM user_facts WHERE status IN (${NOT_TRAVELLING})`);
  if (!hasTable(db, "learnings")) return;
  const gone = `SELECT id FROM learnings WHERE status IN (${NOT_TRAVELLING})`;
  for (const [t, col] of [["feedback", "learning_id"], ["injections", "learning_id"], ["correction_events", "learning_id"], ["correction_events", "matched_learning_id"]]) {
    if (hasTable(db, t) && cols(db, t).includes(col)) db.exec(`DELETE FROM "${t}" WHERE "${col}" IN (${gone})`);
  }
  db.exec(`DELETE FROM learnings WHERE status IN (${NOT_TRAVELLING})`);
  for (const col of ["supersedes", "superseded_by"]) {
    if (cols(db, "learnings").includes(col)) db.exec(`UPDATE learnings SET "${col}" = NULL WHERE "${col}" IS NOT NULL AND "${col}" NOT IN (SELECT id FROM learnings)`);
  }
}

// A fact goes once per selected project it belongs to (export_project = that id); a global
// fact only with global memory. Its project lists and promotion stamp never travel.
function scopeFacts(db, { ids, slugs, all, globalMemory }) {
  const c = cols(db, "user_facts");
  const keep = c.filter((x) => !["projects", "project_ids", "promoted_at", "export_project"].includes(x));
  const list = keep.map((x) => `"${x}"`).join(", ");
  db.exec(`CREATE TABLE user_facts_export AS SELECT ${list}, NULL AS export_project FROM user_facts WHERE 0`);
  const has = (col) => c.includes(col);
  const projectIds = all && has("project_ids") ? db.prepare("SELECT DISTINCT value AS v FROM user_facts, json_each(COALESCE(project_ids, '[]'))").all().map((r) => r.v) : ids;
  for (const id of projectIds) {
    if (has("project_ids")) db.prepare(`INSERT INTO user_facts_export SELECT ${list}, ? FROM user_facts WHERE EXISTS (SELECT 1 FROM json_each(COALESCE(project_ids, '[]')) WHERE value = ?)`).run(id, id);
  }
  if (!all && has("projects") && slugs.length) {
    // A fact known only by its slug (from before project ids): its first selected slug's project.
    const none = has("project_ids") ? "COALESCE(project_ids, '[]') IN ('[]', '') AND " : "";
    for (const s of slugs) db.prepare(`INSERT INTO user_facts_export SELECT ${list}, ? FROM user_facts WHERE ${none}EXISTS (SELECT 1 FROM json_each(COALESCE(projects, '[]')) WHERE value = ?)`).run(s, s);
  }
  if (globalMemory) {
    const none = (col) => (has(col) ? `COALESCE(${col}, '[]') IN ('[]', '')` : "1");
    db.exec(`INSERT INTO user_facts_export SELECT ${list}, NULL FROM user_facts WHERE ${none("project_ids")} AND ${none("projects")}`);
  }
  db.exec("DROP TABLE user_facts");
  db.exec("ALTER TABLE user_facts_export RENAME TO user_facts");
}

function counts(db) {
  const out = {};
  for (const { name } of db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name").all()) {
    if (name === "sqlite_sequence") continue;
    out[name] = db.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get().n;
  }
  return out;
}

/**
 * A copy of the store at `dbPath`, scoped to projectIds (null: every project) and slugs (rows
 * from before project ids), written to dest (which must not exist). Global tables and global
 * facts travel only with globalMemory (default: when every project goes).
 * → { dest, schemaVersion, tables, bytes, sha256 }
 */
export async function exportStore(dbPath, { dest, projectIds = null, slugs = [], globalMemory = projectIds == null, root } = {}) {
  if (typeof dest !== "string" || !dest) throw fail("EXPORT_BAD_DEST", "exportStore: dest is required");
  dest = path.resolve(dest);
  // A destination that is itself a link (dangling or not) is never written through.
  try {
    if (fs.lstatSync(dest).isSymbolicLink()) throw fail("EXPORT_BAD_DEST", `exportStore: ${dest} is a link; name a file`);
  } catch (e) {
    if (e?.code === "EXPORT_BAD_DEST") throw e;
  }
  // Nothing the packs keep (plans, handoffs, the map, skill data, their key and settings) is a place an export writes into or over.
  // `root`: the ad root the store sits in (default: the folder holding the store file).
  if ((await import("../packs/stores.mjs")).isExportExcluded(root ?? path.dirname(path.resolve(dbPath)), dest)) throw fail("EXPORT_EXCLUDED", `exportStore: ${dest} is where the packs keep their data; choose another place`);
  if (fs.existsSync(dest)) throw fail("EXPORT_DEST_EXISTS", `exportStore: ${dest} already exists`);
  if (!fs.existsSync(dbPath)) throw fail("EXPORT_NO_STORE", "exportStore: this memory has no store yet");
  if (projectIds != null && !Array.isArray(projectIds)) throw fail("EXPORT_BAD_PROJECTS", "exportStore: projectIds must be an array");
  const all = projectIds == null;
  const ids = (projectIds ?? []).map(String);
  const slugList = (Array.isArray(slugs) ? slugs : []).map(String);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const live = await openDatabase(dbPath);
  if (!live) throw fail("NO_DRIVER", "no SQLite driver could open the store");
  try {
    live.prepare("VACUUM INTO ?").run(dest);
  } finally {
    live.close();
  }
  let db;
  try {
    db = await openDatabase(dest);
    const tables = db.prepare("SELECT name, sql FROM sqlite_schema WHERE type = 'table'").all();
    for (const t of tables) if (/^CREATE VIRTUAL TABLE/i.test(t.sql ?? "")) db.exec(`DROP TABLE IF EXISTS "${t.name}"`);
    for (const o of db.prepare("SELECT type, name FROM sqlite_schema WHERE type IN ('trigger','view','index') AND name NOT LIKE 'sqlite_autoindex%'").all()) db.exec(`DROP ${o.type.toUpperCase()} IF EXISTS "${o.name}"`);
    // A note the user asked to remove (an older version only marked it): its mark doesn't travel, so neither does the note.
    if (hasTable(db, "events") && hasTable(db, "learnings") && cols(db, "learnings").includes("accepted_by")) db.exec("UPDATE learnings SET status = 'hidden' WHERE accepted_by IS NULL AND id IN (SELECT learning_id FROM events WHERE kind = 'marked')");
    const inList = (n) => (n ? `(${new Array(n).fill("?").join(",")})` : "(NULL)");
    for (const { name } of db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all()) {
      if (/^sqlite_/.test(name) || name === "schema_version") continue;
      const reg = tableByName(name);
      if (!reg || reg.export === "exclude" || isShadowTable(name)) {
        db.exec(`DROP TABLE IF EXISTS "${name}"`);
        continue;
      }
      if (reg.export === "global") {
        if (!globalMemory) db.exec(`DELETE FROM "${name}"`);
        continue;
      }
      if (name === "user_facts") {
        scopeFacts(db, { ids, slugs: slugList, all, globalMemory });
        continue;
      }
      if (all) continue;
      const c = new Set(cols(db, name));
      const byId = c.has("project_id") ? `"project_id" IN ${inList(ids.length)}` : "0";
      const bySlug = c.has("project_slug") ? `(${c.has("project_id") ? '"project_id" IS NULL AND ' : ""}"project_slug" IN ${inList(slugList.length)})` : "0";
      db.prepare(`DELETE FROM "${name}" WHERE NOT (COALESCE(${byId}, 0) OR COALESCE(${bySlug}, 0))`).run(...(c.has("project_id") ? ids : []), ...(c.has("project_slug") ? slugList : []));
    }
    dropUnshared(db);
    db.exec("VACUUM");
    const result = { schemaVersion: versionOf(db), tables: counts(db) };
    db.close();
    db = null;
    const bytes = fs.readFileSync(dest);
    return { dest, ...result, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
  } catch (e) {
    try {
      db?.close();
    } catch {
      // already closed
    }
    for (const f of [dest, `${dest}-wal`, `${dest}-shm`]) fs.rmSync(f, { force: true });
    throw e;
  }
}

/**
 * What a store copy holds, read-only. → { schemaVersion, current, newer, tables, problems }
 * problems: why importStore would refuse it (empty when it can merge).
 */
export async function inspect(file) {
  file = path.resolve(String(file ?? ""));
  if (!fs.existsSync(file)) throw fail("INSPECT_NO_FILE", `inspect: ${file} doesn't exist`);
  const size = fs.statSync(file).size;
  if (size > IMPORT_LIMITS.bytes) {
    return { file, schemaVersion: null, current: SCHEMA_VERSION, newer: false, tables: {}, problems: [`it is larger than an import takes (${size} bytes; at most ${IMPORT_LIMITS.bytes})`] };
  }
  const db = await openReadOnly(file);
  try {
    const schemaVersion = versionOf(db);
    const newer = schemaVersion != null && schemaVersion > SCHEMA_VERSION;
    const problems = [];
    if (schemaVersion == null || Number.isNaN(schemaVersion)) problems.push("it has no readable schema version");
    if (newer) problems.push(`it is from a newer version of the store (schema ${schemaVersion}; this one reads ${SCHEMA_VERSION})`);
    const objects = db.prepare("SELECT type, name, sql FROM sqlite_schema").all();
    for (const o of objects) {
      if (o.type === "table" && o.name === "sqlite_sequence") continue;
      if (o.type === "index" && o.sql === null && /^sqlite_autoindex_/.test(o.name)) continue;
      if (o.type !== "table" || /^CREATE VIRTUAL TABLE/i.test(o.sql ?? "")) problems.push(`it has parts an export doesn't make (${o.type === "table" ? "virtual table" : o.type} '${o.name}')`);
      else if (!KEPT.has(o.name)) problems.push(`it has a table an export doesn't carry ('${o.name}')`);
    }
    const tables = counts(db);
    for (const [t, n] of Object.entries(tables)) if (n > IMPORT_LIMITS.rows) problems.push(`'${t}' holds more rows than an import takes (${n}; at most ${IMPORT_LIMITS.rows})`);
    if (!problems.length) {
      for (const t of Object.keys(tables)) {
        for (const c of cols(db, t).filter((x) => CAPPED.includes(x))) {
          const n = db.prepare(`SELECT MAX(LENGTH("${c}")) AS n FROM "${t}"`).get()?.n ?? 0;
          if (n > IMPORT_LIMITS.text) problems.push(`'${t}.${c}' holds a text longer than an import takes (${n}; at most ${IMPORT_LIMITS.text})`);
        }
      }
    }
    if (!newer && !problems.length) {
      const ours = await columnsOfThisVersion();
      for (const t of Object.keys(tables)) {
        for (const c of cols(db, t)) {
          if (NEVER_TRAVEL[t]?.has(c)) problems.push(`'${t}.${c}' never travels in an export`);
          else if (!ours.get(t)?.has(c) && !EXPORT_ONLY[t]?.has(c)) problems.push(`'${t}' has a column this store doesn't have ('${c}')`);
        }
      }
      if (!problems.length) {
        const integrity = Object.values(db.prepare("PRAGMA integrity_check").get() ?? {})[0];
        if (integrity !== "ok") problems.push(`it failed its integrity check (${integrity})`);
      }
    }
    return { file, schemaVersion, current: SCHEMA_VERSION, newer, tables, problems };
  } finally {
    db.close();
  }
}

/**
 * Merge a store copy into `handle` (this memory's open store). projects maps a copy's project
 * id (or, for rows from before project ids, its slug) to { id, dir } here (default: the same id). → { importId, dryRun, inserted: {table: n}, deduped, quarantined }
 */
export async function importStore(handle, { src, dryRun = false, projects = {} } = {}) {
  const info = await inspect(src);
  if (info.newer) throw fail("IMPORT_NEWER_SCHEMA", `importStore: ${info.problems[0]}`);
  if (info.problems.length) throw fail("IMPORT_REFUSED", `importStore: ${info.problems.join("; ")}`);
  const db = handle.raw;
  const from = await openReadOnly(info.file);
  const importId = ulid();
  const origin = `import:${importId}`;
  const inserted = {};
  let deduped = 0;
  let quarantined = 0;
  const projectOf = (bundleId, slug) => {
    const p = (bundleId != null ? projects?.[bundleId] : null) ?? (slug != null ? projects?.[slug] : null);
    if (p) return { id: p.id ?? bundleId, slug: p.dir ? projectSlug(path.resolve(p.dir)) : (slug ?? p.id ?? bundleId), path: p.dir ? path.resolve(p.dir) : null };
    return { id: bundleId ?? null, slug: slug ?? bundleId ?? null, path: null };
  };
  const tcols = new Map();
  const tc = (t) => tcols.get(t) ?? tcols.set(t, new Set(cols(db, t))).get(t);
  const srcHas = (t) => hasTable(from, t);
  const record = hasTable(db, "import_rows");
  const insert = (table, obj) => {
    const keys = Object.keys(obj).filter((k) => tc(table).has(k));
    const r = db.prepare(`INSERT INTO "${table}" (${keys.map((k) => `"${k}"`).join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`).run(...keys.map((k) => obj[k]));
    const rid = Number(r.lastInsertRowid);
    if (record) db.prepare("INSERT INTO import_rows (import_id, table_name, row_id) VALUES (?, ?, ?)").run(importId, table, rid);
    inserted[table] = (inserted[table] ?? 0) + 1;
    return rid;
  };
  const pick = (row, table, skip) => Object.fromEntries(Object.entries(row).filter(([k]) => tc(table).has(k) && !skip.includes(k)));
  const ids = { learnings: new Map(), sessions: new Set() };
  // The copy is read whole before the store's write lock is taken (inspect capped its size).
  const rows = {};
  try {
    for (const t of ["sessions", "learnings", "user_facts", "proposals", "skill_variants", "feedback", "correction_events", "injections"]) {
      if (!srcHas(t)) continue;
      const list = cols(from, t).map((c) => `"${c.replace(/"/g, '""')}"`).join(", ");
      rows[t] = from.prepare(`SELECT ${list} FROM "${t}"${t === "learnings" ? " ORDER BY id" : ""}`).all();
    }
  } finally {
    from.close();
  }
  const tagsOf = (v) => {
    try {
      const a = JSON.parse(v ?? "[]");
      return Array.isArray(a) ? a.map(String) : [];
    } catch {
      return [];
    }
  };
  db.exec("BEGIN IMMEDIATE");
  try {
    if (rows.sessions) {
      for (const r of rows.sessions) {
        ids.sessions.add(r.id);
        if (db.prepare("SELECT 1 FROM sessions WHERE id = ?").get(r.id)) continue;
        const p = projectOf(r.project_id, r.project_slug);
        insert("sessions", { ...pick(r, "sessions", ["project_id", "project_slug", "project_path", "transcript_path"]), project_id: p.id, project_slug: p.slug, project_path: p.path ?? p.slug ?? "", transcript_path: null });
      }
    }
    if (rows.learnings) {
      const lc = tc("learnings");
      const later = [];
      for (const r of rows.learnings) {
        const p = projectOf(r.project_id, r.project_slug);
        const text = String(r.text ?? "");
        const nk = normKey(text);
        const hash = scopedContentHash(p.slug, text);
        // The same note here: by its normalised text in the project, or by the content hash it
        // would be stored under (the unique key), so a re-import never collides with it.
        const dup = (lc.has("norm_key") ? db.prepare("SELECT id FROM learnings WHERE norm_key = ? AND (project_id IS ? OR (project_id IS NULL AND project_slug IS ?))").get(nk, p.id, p.slug) : null)
          ?? db.prepare("SELECT id FROM learnings WHERE content_hash = ?").get(hash);
        if (dup) {
          ids.learnings.set(r.id, dup.id);
          deduped++;
          continue;
        }
        const screen = screenLearning({ text, evidence_quote: String(r.evidence ?? ""), tags: tagsOf(r.tags) });
        const secret = findSecrets(`${text}\n${r.evidence ?? ""}`).length > 0;
        const kept = r.status === "quarantined" || r.status === "rejected" ? r.status : screen.verdict !== "clean" || secret ? "quarantined" : "pending";
        if (kept === "quarantined") quarantined++;
        const row = {
          ...pick(r, "learnings", ["id", "project_id", "project_slug", "project_path", "content_hash", "norm_key", "status", "origin", "applied_to", "quarantine_reason", "supersedes", "superseded_by", "session_id", "promote_request", "global_accepted_at", "retrieval_count", "accepted_by", "accepted_at", "provenance", "status_at"]),
          project_id: p.id,
          project_slug: p.slug,
          content_hash: hash,
          status: kept,
          session_id: r.session_id && ids.sessions.has(r.session_id) ? r.session_id : null,
          norm_key: nk,
          project_path: p.path,
          origin,
          // Who accepted it is never imported: the user accepts it here, in review.
          provenance: "import",
          applied_to: `${kept === "quarantined" ? "quarantined" : "proposed"}:import`,
          ...(kept === "quarantined" ? { quarantine_reason: secret ? "secret-shaped text" : screen.reasons.join(", ") || "imported as quarantined" } : {}),
        };
        const nid = insert("learnings", row);
        ids.learnings.set(r.id, nid);
        if (r.supersedes) later.push([nid, r.supersedes]);
      }
      for (const [nid, old] of later) if (ids.learnings.has(old)) db.prepare("UPDATE learnings SET supersedes = ? WHERE id = ?").run(ids.learnings.get(old), nid);
    }
    if (rows.user_facts) {
      const fc = tc("user_facts");
      for (const r of rows.user_facts) {
        const p = r.export_project ? projectOf(r.export_project, null) : null;
        const text = String(r.text ?? "");
        const hash = learningContentHash(`${p?.id ?? ""}\u{0}${text}`);
        const dup = fc.has("content_hash") ? db.prepare("SELECT id FROM user_facts WHERE content_hash = ?").get(hash) : null;
        if (dup) {
          db.prepare("UPDATE user_facts SET observed_count = observed_count + 1 WHERE id = ?").run(dup.id);
          deduped++;
          continue;
        }
        const flagged = screenLearning({ text, evidence_quote: String(r.evidence ?? ""), tags: [] }).verdict !== "clean" || findSecrets(`${text}\n${r.evidence ?? ""}`).length > 0;
        if (flagged) quarantined++;
        insert("user_facts", {
          ...pick(r, "user_facts", ["id", "projects", "project_ids", "promoted_at", "export_project", "content_hash", "status", "origin", "source_session", "supersedes", "global_accepted_at", "accepted_by", "accepted_at", "provenance", "status_at"]),
          status: flagged ? "quarantined" : "pending",
          provenance: "import",
          project_ids: JSON.stringify(p ? [p.id] : []),
          projects: JSON.stringify(p ? [p.slug] : []),
          content_hash: hash,
          origin,
        });
      }
    }
    // Global tables arrive only when the copy holds rows of them (an export with global memory).
    // A row already here (the same skill variant, or the same proposal) isn't added again.
    for (const t of ["proposals", "skill_variants"]) {
      if (!rows[t] || !hasTable(db, t)) continue;
      for (const r of rows[t]) {
        const row = pick(r, t, ["id"]);
        const keys = t === "skill_variants" ? ["skill_name", "body_hash"] : ["kind", "title", "diff", "created_at"];
        const usable = keys.filter((k) => tc(t).has(k));
        if (usable.length && db.prepare(`SELECT 1 FROM "${t}" WHERE ${usable.map((k) => `"${k}" IS ?`).join(" AND ")}`).get(...usable.map((k) => row[k] ?? null))) {
          deduped++;
          continue;
        }
        insert(t, row);
      }
    }
    // Rows about notes: their note remapped (deduped → the one here; a note that didn't come → dropped).
    for (const t of ["feedback", "correction_events", "injections"]) {
      if (!rows[t] || !hasTable(db, t)) continue;
      const s = new Set(rows[t].length ? Object.keys(rows[t][0]) : []);
      for (const r of rows[t]) {
        const lid = r.learning_id != null ? ids.learnings.get(r.learning_id) : null;
        if (s.has("learning_id") && r.learning_id != null && !lid) continue;
        const p = projectOf(r.project_id, r.project_slug);
        insert(t, {
          ...pick(r, t, ["id", "project_id", "project_slug", "learning_id", "matched_learning_id", "norm_key"]),
          learning_id: lid ?? null,
          matched_learning_id: r.matched_learning_id != null ? (ids.learnings.get(r.matched_learning_id) ?? null) : null,
          project_id: p.id,
          project_slug: p.slug,
          norm_key: typeof r.text === "string" ? normKey(r.text) : null,
        });
      }
    }
    if (db.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'learnings_fts'").get()) db.exec("INSERT INTO learnings_fts(learnings_fts) VALUES ('rebuild')");
    db.exec(dryRun ? "ROLLBACK" : "COMMIT");
  } catch (e) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // no transaction left
    }
    throw e;
  }
  return { importId: dryRun ? null : importId, dryRun: Boolean(dryRun), inserted, deduped, quarantined };
}
