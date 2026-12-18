// Fixtures for the map drift tests (plugin-packs-2, M2): a committed repository with the map doc, and the index built at that commit.

import assert from "node:assert/strict";
import { commitAll, MAP_TEXT, repo, writeDoc } from "./map-fixtures.mjs";
import { packProjectKey } from "../src/packs/project-key.mjs";
import { rebuildIndex } from "../src/packs/map/map-index.mjs";

export { cleanup, commitAll, git, MAP_TEXT } from "./map-fixtures.mjs";

/** A repo with `extra` tracked files, the map doc committed, and the map's index built at that commit. → { cwd, root, env, agentEnv, project, drift } */
export function mapped(extra = {}, text = MAP_TEXT) {
  const r = repo(extra);
  writeDoc(r.cwd, text);
  commitAll(r.cwd, "doc");
  const project = packProjectKey(r.cwd, { create: true, env: r.env });
  const built = rebuildIndex({ cwd: r.cwd, root: r.root, project });
  assert.equal(built.ok, true, JSON.stringify(built));
  return { ...r, project, drift: (o = {}) => ({ cwd: r.cwd, env: r.env, root: r.root, project, remainingMs: 8000, ...o }) };
}
