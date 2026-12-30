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
