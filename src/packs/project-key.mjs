// The project key the packs' stores use (plugin-packs-2 plan, 3.1: "the one wrap-up uses"): the project's id from ad's registry
// (projects.mjs). It is a plain folder name under <ad root>/memory/<store>/, so a value that is not one is refused (null).
// Synchronous and database-free: a hook may call it. `create` makes the registry entry for a folder ad has not met yet; a reader
// leaves it off, so looking never writes.

import path from "node:path";
import { projectIdOf } from "../memory/projects.mjs";
import { KEY_SEG as SEG } from "./project-key-read.mjs";

/** → the key for a project folder, or null (no folder, no id yet and not creating, or an id that is not a plain name). */
export function packProjectKey(cwd, { create = false, env = process.env } = {}) {
  if (typeof cwd !== "string" || !cwd) return null;
  try {
    const id = projectIdOf(path.resolve(cwd), { create, env });
    return id && SEG.test(id) && !id.includes("..") ? id : null;
  } catch {
    return null;
  }
}
