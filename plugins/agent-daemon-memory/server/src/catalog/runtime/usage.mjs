// The catalog's usage log: ids of shipped items and numbers. Never a query, a path or a name of the
// user's own.
//
//   <ad root>/memory/catalog-usage/<projectKey>/<yyyy-mm>.jsonl   120 bytes a line, 1 MB a month, a year kept
//   { t: <unix seconds>, e: "search"|"empty"|"get"|"install", id?, v?, n?: rows returned, rk?: rank in the search before }
//
// A search's `id` is the clear match whose text its answer carried. That is shown, not asked for, so it is no "get".
//
// It follows the skill usage log's switch: evolve.log=off or packs.enabled=off writes nothing. A log
// that can't be written never fails what it logs.
import fs from "node:fs";
import path from "node:path";
import { logMode, monthName, pruneOld, rotate } from "../../packs/evolve/log.mjs";
import { walkInside } from "../../packs/store.mjs";
import { installContext } from "./installed.mjs";

export const STORE = "catalog-usage";
export const LINE_MAX = 120;
export const MONTH_MAX = 1024 * 1024;
export const EVENTS = Object.freeze(["search", "empty", "get", "install"]);
export const RANK_WINDOW_S = 300;
const MONTH_RE = /^\d{4}-\d{2}\.jsonl$/;
const O_NOFOLLOW = fs.constants.O_NOFOLLOW ?? 0;

// What each project was last shown, in this process: a server's searches rank its loads, a one-shot
// command has nothing before it.
const lastSearch = new Map();

const small = (v) => Number.isInteger(v) && v >= 0 && v < 1000;

/** The line for a record, or null. `shipped` holds the catalog's ids: any other is stored as `other`. */
export function buildLine({ t, e, id, v, n, rk }, shipped) {
  if (!EVENTS.includes(e)) return null;
  const row = { t: Math.floor(Number(t) || 0), e };
  if (id !== undefined) row.id = shipped.has(id) ? id : "other";
  if (small(v) && v > 0) row.v = v;
  if (small(n)) row.n = n;
  if (small(rk) && rk > 0) row.rk = rk;
  const line = `${JSON.stringify(row)}\n`;
  return Buffer.byteLength(line) <= LINE_MAX ? line : null;
}

function append(root, key, line, now) {
  const dir = walkInside(root, ["memory", STORE, key], { create: true });
  const file = path.join(dir, monthName(now));
  const found = fs.lstatSync(file, { throwIfNoEntry: false });
  if (found && (!found.isFile() || found.nlink > 1)) return;
  if (found && found.size + Buffer.byteLength(line) > MONTH_MAX) {
    // Half a full month goes; a file far over is cut until the line fits.
    while (fs.statSync(file).size + Buffer.byteLength(line) > MONTH_MAX) rotate(dir, file);
  }
  const fd = fs.openSync(file, fs.constants.O_WRONLY | fs.constants.O_APPEND | fs.constants.O_CREAT | O_NOFOLLOW, 0o600);
  try {
    fs.writeSync(fd, line);
  } finally {
    fs.closeSync(fd);
  }
  if (!found) pruneOld(dir, now);
}

/**
 * Log one event of this project. `rec`: { e, id?, n?, ids? } where `ids` is what a search listed, in
 * order, and its `id` the one item whose text it showed. A folder ad has not met has no log.
 */
export function logUse(index, { e, id, n, ids }, { cwd, env = process.env, now = Date.now() } = {}) {
  try {
    if (!cwd || logMode({ env }) === "off") return;
    const ctx = installContext({ index, cwd, env });
    const key = ctx.key;
    if (!key) return;
    const t = Math.floor(now / 1000);
    if (e === "search" || e === "empty") lastSearch.set(key, { t, ids: ids ?? [] });
    const before = e === "get" ? lastSearch.get(key) : null;
    const rk = before && t - before.t <= RANK_WINDOW_S ? before.ids.indexOf(id) + 1 : 0;
    const line = buildLine({ t, e, id, v: index.byId.get(id)?.version, n, rk }, index.byId);
    if (line) append(ctx.root, key, line, now);
  } catch {
    // the log is never the reason a read or an install fails
  }
}

/** The events of one project since `since` (unix seconds), oldest first; a line this module would not write is skipped. */
export function readEvents(root, key, since = 0) {
  const out = [];
  try {
    const dir = walkInside(root, ["memory", STORE, key], { create: false });
    for (const name of dir ? fs.readdirSync(dir).filter((n) => MONTH_RE.test(n)).sort() : []) {
      const file = path.join(dir, name);
      const st = fs.lstatSync(file);
      if (!st.isFile() || st.size > 2 * MONTH_MAX) continue;
      for (const line of fs.readFileSync(file, "utf8").split("\n")) {
        try {
          const row = JSON.parse(line);
          if (EVENTS.includes(row?.e) && Number.isInteger(row.t) && row.t >= since) out.push(row);
        } catch {
          // an empty or broken line
        }
      }
    }
  } catch {
    // no log yet
  }
  return out.sort((a, b) => a.t - b.t);
}
