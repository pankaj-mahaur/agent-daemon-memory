// What the catalog installed, in its own file with the shape of ad's install ledger: the memory
// installer rewrites its ledger without knowing of these writes. It is a record of what is on disk,
// never a licence to delete: a file goes only while it is still the bytes that were written.
//   catalog-item  one install: { id, version, sha }, with a marker file in its folder
//   catalog-file  one written file: { sha256 }
// A row of a project holds the project's key and a relative path, never the project's folder.
import crypto from "node:crypto";
import path from "node:path";
import { itemId, openLedger2ForWrite, removalDecision, upsertItem, writeLedger2 } from "../../memory-install/ledger2.mjs";
import { ownVersion } from "../../memory/own-version.mjs";
import { KEY_SEG } from "../../packs/project-key-read.mjs";

import { USER_KEY, bytesOf, plain, readMarker } from "./marker.mjs";

export { MARKER, USER_KEY, markerText, readMarker } from "./marker.mjs";
export const LEDGER_MAX = 400;
export const catalogLedgerFile = (root) => path.join(root, "memory", "ledger-catalog.json");

const NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
const AREAS = ["skills", "agents", "project", "attached"]; // where the paths start: a host's skill or agent folder, the project (templates), or another item's folder
const FILE_MAX = 1024 * 1024;

/** A relative "/" path that stays where it starts. */
const isRel = (p) => typeof p === "string" && p.split("/").every((s) => s && s !== "." && s !== ".." && !/[\\:\0]/.test(s));

/** → openLedger2ForWrite's { ledger, note? } or { refuse }. */
export const openCatalogLedger = (root, opts = {}) => openLedger2ForWrite(root, { ...opts, file: catalogLedgerFile(root) });

/** → null when written, else why not. */
export async function saveCatalogLedger(root, ledger) {
  if (ledger.items.length > LEDGER_MAX) return `the catalog ledger holds at most ${LEDGER_MAX} entries (this would be ${ledger.items.length}): uninstall items first.`;
  await writeLedger2(root, ledger, { file: catalogLedgerFile(root) });
  return null;
}

// A user row carries its full path: with `dir`, only the rows of that config folder are this install's.
const ofInstall = ({ host, scope, key, area, name, dir }) => (r) =>
  r.host === host && r.locator?.scope === scope && r.locator.key === key && r.locator.area === area && r.locator.name === name &&
  (scope !== "user" || !dir || String(r.file).startsWith(path.join(dir, path.sep)));

/** → { item: row | null, files: rows } of one install. */
export function installRows(ledger, install) {
  const rows = ledger.items.filter(ofInstall(install));
  return { item: rows.find((r) => r.kind === "catalog-item") ?? null, files: rows.filter((r) => r.kind === "catalog-file") };
}

export function dropInstall(ledger, install) {
  const match = ofInstall(install);
  ledger.items = ledger.items.filter((r) => !match(r));
}

/**
 * Record one install, replacing what was recorded for it. `dir` is the folder the paths start in,
 * `item` is { id, version, sha }, `files` are [{ path, sha256 }]. Bad input throws.
 */
export function recordInstall(ledger, { host, scope, key, area = "skills", name, dir, item, files, now = new Date() }) {
  const bad = (what) => {
    throw new Error(`catalog ledger: ${what}`);
  };
  if (scope !== "project" && scope !== "user") bad("scope");
  if (!KEY_SEG.test(key) || key.includes("..") || (scope === "user") !== (key === USER_KEY)) bad("key");
  if (!AREAS.includes(area)) bad("area");
  if (!NAME.test(name)) bad("name");
  for (const f of files) if (!isRel(f.path) || (area === "skills" && !f.path.startsWith(`${name}/`))) bad("file path");

  const at = { scope, key, area, name };
  // A user row carries its full path: two accounts of one user have two user folders.
  const full = (...p) => (scope === "user" ? path.join(dir, ...p) : null);
  const rows = [
    { host, kind: "catalog-item", file: full(name), locator: at, value: { id: item.id, version: item.version, sha: item.sha } },
    ...files.map((f) => ({ host, kind: "catalog-file", file: full(...f.path.split("/")), locator: { ...at, path: f.path }, value: { sha256: f.sha256 } })),
  ];
  const keep = new Set(rows.map(itemId));
  const match = ofInstall({ host, ...at, dir });
  ledger.items = ledger.items.filter((r) => !match(r) || keep.has(r.id));
  for (const row of rows) upsertItem(ledger, { ...row, version: ownVersion(), now });
}

/**
 * The path of `segs` below `base` when no part of it is a link: { file, stat }, { gone: true } when
 * something is missing, or {} for a link or a non-folder on the way.
 */
/** What the row's file or folder is now, as removalDecision reads it (undefined: gone). */
function live(row, base, segs) {
  const at = plain(base, segs);
  if (at.gone) return undefined;
  if (row.kind === "catalog-item") {
    const marker = at.stat?.isDirectory() ? readMarker(at.file) : null;
    return marker ? { marker: true, id: marker.id, version: marker.version, sha: marker.sha } : { marker: false };
  }
  const bytes = at.stat?.isFile() ? bytesOf(at.file, FILE_MAX) : null;
  return { sha256: bytes ? crypto.createHash("sha256").update(bytes).digest("hex") : null };
}

/**
 * What uninstall does with one row: { action: "remove" | "keep" | "gone", why? }. `dir` is the
 * folder the row's paths start in; `base` the folder below which no link is followed (the project,
 * or for the user scope `dir` itself). Ask an item row only for a folder install: a single file has
 * no marker, and its file row decides.
 */
export function rowDecision(row, { base, dir }) {
  const foreign = { action: "keep", why: "it isn't in this install folder" };
  const rel = row.kind === "catalog-item" ? row.locator?.name : row.locator?.path;
  if (!isRel(rel)) return foreign;
  const file = path.join(dir, ...rel.split("/"));
  if (row.locator.scope === "user" && (!row.file || path.resolve(row.file) !== path.resolve(file))) return foreign;
  const below = path.relative(base, file).split(path.sep);
  if (below[0] === ".." || path.isAbsolute(below[0])) return foreign;
  return removalDecision({ ...row, file }, live(row, base, below), { skillRoots: [dir] });
}
