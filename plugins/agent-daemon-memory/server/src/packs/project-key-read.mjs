// The packs' project key (project-key.mjs) for a reader that must stay light: the same id, found read-only through
// memory/project-lookup.mjs, so it loads neither the registry writer nor its lock. A hook on every write (the plan gate) uses this.

import path from "node:path";
import { lookupProjectId } from "../memory/project-lookup.mjs";

export const KEY_SEG = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

/** → the key for a project folder ad already knows, or null. Never writes. */
export function readProjectKey(cwd, { env = process.env } = {}) {
  if (typeof cwd !== "string" || !cwd) return null;
  try {
    const id = lookupProjectId(path.resolve(cwd), { env });
    return id && KEY_SEG.test(id) && !id.includes("..") ? id : null;
  } catch {
    return null;
  }
}
