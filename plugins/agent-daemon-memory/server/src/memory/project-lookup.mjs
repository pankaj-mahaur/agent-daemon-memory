// The read-only half of the project registry (projects.mjs): find a folder's project id without writing anything and
// without the registry lock, so a hook that only looks a project up (the catalog's, on a session start) loads neither the lock
// nor the writer. projects.mjs re-exports these and adds the writes (resolveProject, transactRegistry, the marker).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { adRoot } from "../ad-root.mjs";

export const PROJECT_ID_RE = /^prj_[0-9A-HJKMNP-TV-Z]{26}$/;

/** The same slug episodic.projectSlug makes (kept here so this module has no DB import). */
export const episodicSlug = (absPath) => path.normalize(absPath).replace(/[\\/:]/g, "-");

const WINDOWS_PATH = /^[A-Za-z]:[\\/]/;
const DRIVE_MOUNT = /^\/mnt\/([A-Za-z])(?=\/|$)/;

/**
 * The same folder as the other system writes it: a drive under Linux (WSL, or one disk with two systems) is `/mnt/d/work/shop`, under Windows
 * `D:\work\shop`. A store that moved between the two holds notes under both. -> the other spellings (both cases of the drive letter), or [].
 */
export function otherSystemPaths(dir, { platform = process.platform } = {}) {
  if (platform === "win32") return WINDOWS_PATH.test(dir) ? [`/mnt/${dir[0].toLowerCase()}/${dir.slice(3).replaceAll("\\", "/")}`] : [];
  const m = platform === "linux" ? DRIVE_MOUNT.exec(dir) : null;
  if (!m || dir.length <= m[0].length + 1) return [];
  const rest = `:${dir.slice(m[0].length).replaceAll("/", "\\")}`;
  return [m[1].toUpperCase() + rest, m[1].toLowerCase() + rest];
}

/**
 * A recorded folder as a path of this system: as it is, from the other system's spelling when that folder is here, else null. Without this
 * `path.resolve` puts `D:\work\shop` inside the folder the process happens to run in.
 */
export function localPath(p, { platform = process.platform, exists = liveDir } = {}) {
  if (typeof p !== "string" || !p) return null;
  const foreign = platform === "win32" ? DRIVE_MOUNT.test(p) : WINDOWS_PATH.test(p) || p.startsWith("\\\\");
  if (!foreign) return p;
  const here = platform === "win32" ? `${p[5].toUpperCase()}:\\${p.slice(7).replaceAll("/", "\\")}` : platform === "linux" && WINDOWS_PATH.test(p) ? `/mnt/${p[0].toLowerCase()}/${p.slice(3).replaceAll("\\", "/")}` : null;
  return here && exists(here) ? here : null;
}

const slugOf = (p) => p.replace(/[\\/:]/g, "-");

/**
 * The slugs a folder's notes have from the other system. One that also fits another folder that is here (`shop-web` and `shop/web` give
 * the same slug) is left out.
 */
export function otherSystemSlugs(dir, registry, { platform = process.platform } = {}) {
  const slugs = otherSystemPaths(dir, { platform }).map(slugOf);
  if (!slugs.length) return [];
  const canon = canonicalDir(dir, { platform });
  const taken = new Set();
  for (const p of registry?.projects ?? []) {
    for (const x of p.paths ?? []) {
      // An entry of the other system, also one an earlier version put behind a folder of this one.
      const other = platform === "win32" ? x.path : (/[A-Za-z]:\\.*$/s.exec(x.path)?.[0] ?? x.path);
      const here = localPath(other, { platform });
      if (!here || !path.isAbsolute(here) || canonicalDir(here, { platform }) === canon) continue;
      for (const o of otherSystemPaths(here, { platform })) if (liveDir(here)) taken.add(slugOf(o));
    }
  }
  return slugs.filter((s) => !taken.has(s));
}

/** A folder's identity for "is this the same folder?": its real path, case-folded on Windows and macOS. */
export function canonicalDir(p, { platform = process.platform } = {}) {
  let out = path.resolve(p);
  try {
    out = fs.realpathSync.native(out);
  } catch {
    // gone: compare by the path as written
  }
  return platform === "win32" || platform === "darwin" ? out.toLowerCase() : out;
}

export const registryPath = ({ env = process.env } = {}) => path.join(adRoot({ env }), "projects.json");
const EMPTY = () => ({ schemaVersion: 1, revision: 0, projects: [] });

export function readRegistry(opts = {}) {
  try {
    const j = JSON.parse(fs.readFileSync(registryPath(opts), "utf8"));
    if (j?.schemaVersion === 1 && Array.isArray(j.projects)) return j;
    if (j?.schemaVersion > 1) {
      const e = new Error("projects.json was written by a newer ad");
      e.code = "REGISTRY_NEWER";
      throw e;
    }
  } catch (e) {
    if (e.code === "REGISTRY_NEWER") throw e;
    // missing or unreadable: empty (a corrupt file is replaced on the next write; doctor reports it)
  }
  return EMPTY();
}

export const markerPath = (dir) => path.join(dir, ".agent-daemon", "project.json");
export function readMarker(dir) {
  try {
    const j = JSON.parse(fs.readFileSync(markerPath(dir), "utf8"));
    return j?.schemaVersion === 1 && PROJECT_ID_RE.test(j.id) ? j.id : null;
  } catch {
    return null;
  }
}

export const liveDir = (p) => {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
};

/** Find the entry for a folder in a registry (no writes). → { entry, step } | null */
export function findProject(registry, dir, { platform = process.platform, marker = readMarker(dir) } = {}) {
  const canon = canonicalDir(dir, { platform });
  const byId = marker ? registry.projects.find((p) => p.id === marker) : null;
  if (byId) {
    // The marker's folder moved here, or this is the folder it names: same project. A
    // copied folder whose original still exists is a new project (step 4).
    const others = byId.paths.filter((x) => canonicalDir(x.path, { platform }) !== canon);
    if (byId.paths.some((x) => canonicalDir(x.path, { platform }) === canon) || !others.some((x) => liveDir(x.path))) return { entry: byId, step: 1 };
  }
  const byPath = registry.projects.find((p) => p.paths.some((x) => canonicalDir(x.path, { platform }) === canon));
  if (byPath) return { entry: byPath, step: 2 };
  const slug = episodicSlug(path.resolve(dir));
  const bySlug = registry.projects.find((p) => p.aliases?.episodic?.includes(slug) && !p.paths.some((x) => liveDir(x.path) && canonicalDir(x.path, { platform }) !== canon));
  if (bySlug) return { entry: bySlug, step: 3 };
  return null;
}

/**
 * A folder's project id as resolveProject(cwd, { create: false }) finds it, but read-only: no registry write, no marker,
 * no lock. → the id, or null (never a project, not registered, or a registry from a newer ad).
 */
export function lookupProjectId(cwd, { env = process.env, platform = process.platform } = {}) {
  const dir = path.resolve(cwd);
  const canon = canonicalDir(dir, { platform });
  const own = canonicalDir(adRoot({ env }), { platform });
  if (path.parse(dir).root === dir || canon === canonicalDir(os.homedir(), { platform }) || canon === own || canon.startsWith(own + path.sep)) return null;
  let reg;
  try {
    reg = readRegistry({ env });
  } catch {
    return null;
  }
  return findProject(reg, dir, { platform })?.entry?.id ?? null;
}
