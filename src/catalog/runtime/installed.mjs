// What the catalog has installed for this project and this user, read from disk: the base copy and
// record kept under the ad root, the marker in each folder, and the files themselves. The ledger is
// a cache of this, so nothing here trusts it.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { adRoot } from "../../ad-root.mjs";
import { KEY_SEG } from "../../packs/project-key-read.mjs";
import { renderInstall } from "./files.mjs";
import { HOSTS, commandForm, installRoot } from "./hosts.mjs";
import { MARKER, USER_KEY, filesSha, readMarker } from "./marker.mjs";
import { projectKeyFor } from "./profile.mjs";
import { below, isRel, lstat, readBelow, removeIfEmpty, removeTree, sha256, writeBelow } from "./safe-fs.mjs";

export const LIVE_HOSTS = Object.freeze(Object.keys(HOSTS).filter((h) => HOSTS[h].live));
export const SCOPES = Object.freeze(["project", "user"]);
const NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
const RECORD = "record.json";

const real = (dir) => {
  try {
    return fs.realpathSync.native(dir);
  } catch {
    return path.resolve(dir);
  }
};

/** The repository root of `cwd`, else `cwd`; null for the home folder, whose folders are the user scope's. */
export function projectRoot(cwd, home) {
  if (!cwd) return null;
  const from = real(cwd);
  const top = real(home);
  let dir = from;
  while (dir !== top && path.dirname(dir) !== dir && !fs.existsSync(path.join(dir, ".git"))) dir = path.dirname(dir);
  const found = fs.existsSync(path.join(dir, ".git")) && dir !== top ? dir : from;
  return found === top || !fs.existsSync(found) ? null : found;
}

/**
 * Everything a verb needs about where it runs. `key` is the project's, or null for a folder ad has
 * not met; `register()` makes it, only when something is about to be written.
 */
export function installContext({ index, cwd = process.cwd(), env = process.env }) {
  const home = path.resolve(env.HOME ?? env.USERPROFILE ?? os.homedir());
  const root = adRoot({ env });
  const projectDir = projectRoot(cwd, home);
  let key = projectDir ? projectKeyFor(projectDir, { env }) : null;
  return {
    index,
    env,
    home,
    root,
    projectDir,
    get key() {
      return key;
    },
    register() {
      key ??= projectDir ? projectKeyFor(projectDir, { env, create: true }) : null;
      return key;
    },
  };
}

/** How an item's link to another item reads: the host's command when installed as a skill, else the tool. */
export const refFor = (host, skills) => (id) => (skills.has(id) ? commandForm(host, skills.get(id)) : `catalog_get ${id}`);

/** -> { dir, anchor }: the folder an install's paths start in, and the one below which no link is followed. */
export function placeOf(ctx, { form, host, scope }) {
  if (form === "outbox") return { dir: ctx.root, anchor: ctx.root };
  if (scope === "project" && !ctx.projectDir) return null;
  if (form === "template") return scope === "project" ? { dir: ctx.projectDir, anchor: ctx.projectDir } : null;
  const dir = installRoot(host, { kind: form === "agent" ? "agent" : "skill", scope, home: ctx.home, projectDir: ctx.projectDir, env: ctx.env });
  return dir ? { dir, anchor: scope === "project" ? ctx.projectDir : dir } : null;
}

/** A path of an install, seen from its anchor (what the link check walks). */
export const fromAnchor = (place, rel) => [path.relative(place.anchor, place.dir).split(path.sep).join("/"), rel].filter(Boolean).join("/");

export const areaOf = (form) => ({ skill: "skills", agent: "agents", template: "project", attached: "attached", outbox: "attached" })[form];

/** A path as it is printed: in the project, from the home folder, or whole. */
export const shown = (ctx, scope, file) => {
  if (scope === "project" && ctx.projectDir && file.startsWith(ctx.projectDir + path.sep)) return path.relative(ctx.projectDir, file).split(path.sep).join("/");
  return file.startsWith(ctx.home + path.sep) ? `~/${path.relative(ctx.home, file).split(path.sep).join("/")}` : file;
};

/** The name the ledger files an install under: its folder or file name, else the item's id. */
export const nameOf = (install) => (install.form === "skill" || install.form === "agent" ? install.as : install.id);

export const sameInstall = (a, b) => a.host === b.host && a.scope === b.scope && a.form === b.form && nameOf(a) === nameOf(b);

/* ---- the records ---- */

/** Two config folders of one account hold separate installs of one name: their state is kept apart. */
const dirTag = (r) => (r.scope === "user" && r.dir ? sha256(r.dir).slice(0, 8) : "");

/** What tells one install's pending file from another's: `.<host>[.<name>][@<folder>]`. */
export const pendingTail = (r) => `.${r.host}${nameOf(r) === r.id ? "" : `.${nameOf(r)}`}${dirTag(r) && `@${dirTag(r)}`}`;

const recordRel = (r) => `memory/catalog-base/${r.key}/${r.id}@${r.version}/${r.host}.${nameOf(r)}${dirTag(r) && `@${dirTag(r)}`}`;

export function writeRecord(ctx, record, files = null) {
  const rel = recordRel(record);
  for (const f of files ?? []) writeBelow(ctx.root, `${rel}/files/${f.path}`, f.text);
  writeBelow(ctx.root, `${rel}/${RECORD}`, `${JSON.stringify(record, null, 2)}\n`);
}

/** The text of one file as it was installed, or null. */
export function baseText(ctx, record, rel) {
  return readBelow(ctx.root, `${recordRel(record)}/files/${rel}`);
}

export function dropRecord(ctx, record) {
  const at = below(ctx.root, recordRel(record));
  removeTree(at.file);
  removeIfEmpty(path.dirname(at.file));
  removeIfEmpty(path.dirname(path.dirname(at.file)));
}

function validRecord(r, key) {
  return (
    r?.schema === 1 && r.key === key && NAME.test(r.id) && NAME.test(r.as) && Number.isInteger(r.version) && typeof r.sha === "string" && /^[0-9a-f]{8,64}$/.test(r.sha) &&
    LIVE_HOSTS.includes(r.host) && SCOPES.includes(r.scope) && (r.scope === "user") === (key === USER_KEY) && ["skill", "agent", "template", "attached", "outbox"].includes(r.form) &&
    Array.isArray(r.files) && r.files.every((f) => isRel(f?.path) && typeof f.sha256 === "string")
  );
}

const names = (dir) => {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
  } catch {
    return [];
  }
};

/** Every record kept for a key, readable or not by this account. */
export function readRecords(ctx, key) {
  if (!key || !KEY_SEG.test(key)) return [];
  const top = `memory/catalog-base/${key}`;
  let base;
  try {
    base = below(ctx.root, top).file;
  } catch {
    return [];
  }
  const out = [];
  for (const version of names(base)) {
    for (const one of names(path.join(base, version))) {
      try {
        const record = JSON.parse(readBelow(ctx.root, `${top}/${version}/${one}/${RECORD}`));
        if (validRecord(record, key)) out.push(record);
      } catch {
        // unreadable: not a record
      }
    }
  }
  return out;
}

/* ---- what is on disk ---- */

/** The bytes of an install's file now: text, null when gone. Throws PathRefused for a link. */
export const liveText = (place, rel) => readBelow(place.anchor, fromAnchor(place, rel));

function markerOf(ctx, host, scope, name) {
  const place = placeOf(ctx, { form: "skill", host, scope });
  if (!place) return null;
  try {
    const { file, stat } = below(place.anchor, fromAnchor(place, name));
    return stat?.isDirectory() ? readMarker(file) : null;
  } catch {
    return null;
  }
}

const fits = (ctx, place, record) => record.files.every((f) => {
  try {
    const text = liveText(place, f.path);
    return text !== null && sha256(text) === f.sha256;
  } catch {
    return false;
  }
});

/** The files at `paths` as they are now, [{ path, sha256, text }], or null when one is gone or behind a link. */
function liveFiles(place, paths) {
  try {
    const files = paths.map((p) => ({ path: p, text: liveText(place, p) }));
    return files.every((f) => f.text !== null) ? files.map((f) => ({ ...f, sha256: sha256(f.text) })) : null;
  } catch {
    return null;
  }
}

/**
 * A record the wrap-up's apply wrote whose folder is gone, marker and every file: an undo took it out, and undo replays
 * file operations only. It is no install any more. (A folder a user deleted after `catalog install` still shows as missing.)
 */
function undone(ctx, record) {
  if (record.by !== "wrapup") return false;
  const place = placeOf(ctx, record);
  if (!place) return false;
  try {
    return [`${record.as}/${MARKER}`, ...record.files.map((f) => f.path)].every((rel) => liveText(place, rel) === null);
  } catch {
    return false;
  }
}

/** The records an undo left behind, of this project and this account. */
export const undoneRecords = (ctx) => [ctx.key, USER_KEY].flatMap((key) => readRecords(ctx, key)).filter((r) => (r.scope !== "user" || r.dir === placeOf(ctx, r)?.dir) && undone(ctx, r));

/** Of the records of one place, the one the disk agrees with: a stopped update can leave two. */
function current(ctx, records) {
  if (records.length === 1) return records[0];
  const [first] = records;
  const marker = first.form === "skill" ? markerOf(ctx, first.host, first.scope, first.as) : null;
  const newest = [...records].sort((a, b) => b.version - a.version);
  return (
    (marker ? newest.find((r) => r.version === marker.version && r.sha === marker.sha) : null) ??
    newest.find((r) => fits(ctx, placeOf(ctx, r), r)) ??
    newest[0]
  );
}

/**
 * A folder with a marker and no record (installed on another machine, or the ad root was cleared). It
 * is taken up when its bytes are exactly this catalog's; else nothing of it is known to be unchanged.
 */
function fromMarker(ctx, { host, scope, name, marker }, skills) {
  const row = ctx.index.byId.get(marker.id);
  if (!NAME.test(marker.id) || !Number.isInteger(marker.version) || !/^[0-9a-f]{8,64}$/.test(String(marker.sha))) return null;
  const install = { schema: 1, id: marker.id, as: name, version: marker.version, sha: marker.sha, kind: row?.kind ?? "skill", host, scope, key: scope === "user" ? USER_KEY : (ctx.key ?? "unregistered"), form: "skill", listed: marker.listed === true, chars: Number.isInteger(marker.chars) ? marker.chars : 0, made: 0, files: [], untracked: true, ...(typeof marker.derives === "string" ? { derives: marker.derives } : {}), ...(scope === "user" ? { dir: placeOf(ctx, { form: "skill", host, scope }).dir } : {}) };
  if (row?.sha === marker.sha && !install.derives) {
    const place = placeOf(ctx, install);
    const record = ctx.index.item(row.id);
    const render = (known, asked) => renderInstall({ row, record }, { form: "skill", host, as: name, listed: install.listed, refForItem: (id) => (asked?.add(id), refFor(host, known)(id)) });
    const asked = new Set();
    render(skills, asked);
    // A link reads as a command only when its item was there at install time, so each such order is tried.
    const links = [...asked].filter((id) => skills.has(id)).slice(0, 4);
    for (let mask = 2 ** links.length - 1; mask >= 0; mask--) {
      const known = new Map(links.filter((_, i) => mask & (1 << i)).map((id) => [id, skills.get(id)]));
      const files = render(known).map((f) => ({ path: f.path, sha256: sha256(f.text), text: f.text }));
      const found = { ...install, files: files.map(({ path: p, sha256: h }) => ({ path: p, sha256: h })) };
      if (fits(ctx, place, found)) return { ...found, untracked: false, adopted: files.map(({ path: p, text }) => ({ path: p, text })) };
    }
    // Its text may differ from this catalog's at the same version, when an item it points to has shipped since or was
    // not there yet. The marker's own hash then tells an unedited copy; the paths are this catalog's, never the marker's.
    const live = liveFiles(place, render(skills).map((f) => f.path));
    if (live && filesSha(live) === marker.files_sha) {
      return { ...install, untracked: false, byMarker: true, files: live.map(({ path: p, sha256: h }) => ({ path: p, sha256: h })), adopted: live.map(({ path: p, text }) => ({ path: p, text })) };
    }
  }
  return install;
}

/** Every install of this project and of this account, records first, then markers without one. */
export function listInstalls(ctx) {
  const groups = new Map();
  for (const key of [ctx.key, USER_KEY]) {
    for (const record of readRecords(ctx, key)) {
      const place = placeOf(ctx, record);
      // A user row of another account's folders is that account's to see.
      if (!place || (record.scope === "user" && record.dir !== place.dir) || undone(ctx, record)) continue;
      const slot = `${record.host} ${record.scope} ${record.form} ${nameOf(record)}`;
      groups.set(slot, [...(groups.get(slot) ?? []), record]);
    }
  }
  const out = [...groups.values()].map((records) => {
    const one = current(ctx, records);
    return records.length > 1 ? { ...one, stale: records.filter((r) => r !== one) } : one;
  });
  const marked = [];
  for (const scope of SCOPES) {
    for (const host of LIVE_HOSTS) {
      const place = placeOf(ctx, { form: "skill", host, scope });
      if (!place) continue;
      let dir;
      try {
        dir = below(place.anchor, fromAnchor(place, MARKER)).file;
      } catch {
        continue;
      }
      for (const name of names(path.dirname(dir))) {
        if (!NAME.test(name) || out.some((i) => i.host === host && i.scope === scope && i.form === "skill" && i.as === name)) continue;
        const marker = markerOf(ctx, host, scope, name);
        if (marker) marked.push({ host, scope, name, marker });
      }
    }
  }
  // Every skill of the host is known before any marker's text is rendered again: items link each other.
  const skillsOf = (host) => new Map([
    ...out.filter((i) => i.host === host && i.form === "skill" && !i.derives).map((i) => [i.id, i.as]),
    ...marked.filter((m) => m.host === host && !m.marker.derives).map((m) => [m.marker.id, m.name]),
  ]);
  for (const at of marked) {
    const install = fromMarker(ctx, at, skillsOf(at.host));
    if (install) out.push(install);
  }
  return out;
}

/**
 * One install against the disk and this catalog. -> { state, edited, latest, row, to?, why? } with
 * state "current" | "behind" | "edited" | "both" | "newer" | "missing" | "retired" | "renamed" |
 * "removed" | "untracked" | "blocked".
 */
export function installState(ctx, install) {
  const row = ctx.index.byId.get(install.id) ?? null;
  const out = { edited: [], row, latest: row?.version ?? null };
  const place = placeOf(ctx, install);
  try {
    let present = false;
    for (const f of install.files) {
      const text = liveText(place, f.path);
      if (text !== null) present = true;
      if (text === null || sha256(text) !== f.sha256) out.edited.push(f.path);
    }
    if (install.form === "skill") present = lstat(below(place.anchor, fromAnchor(place, `${install.as}/${MARKER}`)).file) !== null;
    if (!present) return { ...out, state: "missing" };
  } catch (e) {
    return { ...out, state: "blocked", why: e.message };
  }
  // Installed by a later release than this program carries: older text never replaces it.
  if (row && row.version < install.version) return { ...out, state: "newer" };
  if (!row || row.status === "retired") {
    const renames = ctx.index.data("renames.json");
    const old = Object.hasOwn(renames, install.id) ? renames[install.id] : null;
    if (old?.reason === "renamed" && old.to) return { ...out, state: "renamed", to: old.to };
    return { ...out, state: row || old ? "retired" : "removed", to: old?.to ?? null };
  }
  if (install.untracked) return { ...out, state: "untracked" };
  const changed = row.sha !== install.sha;
  return { ...out, state: changed ? (out.edited.length ? "both" : "behind") : out.edited.length ? "edited" : "current" };
}

/** The pending merges waiting for a key: [{ id, version, tail, key, file }]. */
export function pendingFiles(ctx) {
  return [ctx.key, USER_KEY].filter(Boolean).flatMap((key) => {
    let dir;
    try {
      dir = below(ctx.root, `memory/catalog-pending/${key}`).file;
      return fs.readdirSync(dir).sort().flatMap((name) => {
        const m = /^([a-z0-9-]+)-v(\d+)((?:\.[a-z0-9-]+)+(?:@[0-9a-f]{8})?)\.md$/.exec(name);
        return m ? [{ id: m[1], version: Number(m[2]), tail: m[3], key, file: path.join(dir, name) }] : [];
      });
    } catch {
      return [];
    }
  });
}
