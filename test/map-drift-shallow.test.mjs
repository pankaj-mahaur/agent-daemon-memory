// M2: a shallow clone has no history behind HEAD, so the index's commit is not there. The check does not need it: blob ids decide, a section
// whose files changed is stale, one that did not is fresh, and nothing errors.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { cleanup, commitAll, git, mapped } from "../testkit/map-drift-fixtures.mjs";
import { tmpDir } from "../testkit/verify-fixtures.mjs";
import { checkDrift } from "../src/packs/map/drift.mjs";
import { readIndex } from "../src/packs/map/map-index.mjs";

after(cleanup);

test("a depth-1 clone: the index's commit is missing (history unknown), a rename is found by blob, a changed file makes its section stale", () => {
  const m = mapped();
  const index = readIndex(m.root, m.project).record; // built at the first commit
  git(m.cwd, ["mv", "src/hooks/routes.mjs", "src/hooks/router.mjs"]);
  commitAll(m.cwd, "rename");
  fs.writeFileSync(path.join(m.cwd, "bin/cli.mjs"), "changed\n");
  commitAll(m.cwd, "edit");
  const dest = path.join(tmpDir("ad-map-shallow-"), "clone");
  git(path.dirname(dest), ["-c", "protocol.file.allow=always", "clone", "-q", "--depth", "1", `file://${m.cwd}`, "clone"]);
  assert.equal(git(dest, ["rev-parse", "--is-shallow-repository"]).trim(), "true");
  const r = checkDrift({ cwd: dest, env: m.env, index, remainingMs: 8000 });
  assert.equal(r.state, "stale");
  assert.equal(r.history, "unknown");
  assert.deepEqual(r.sections[0].changes, [{ kind: "renamed", path: "src/hooks/routes.mjs", to: "src/hooks/router.mjs" }]);
  assert.deepEqual(r.sections[1].changes, [{ kind: "modified", path: "bin/cli.mjs" }]);
});

test("a shallow clone with nothing changed under the anchors is fresh", () => {
  const m = mapped();
  const index = readIndex(m.root, m.project).record;
  fs.writeFileSync(path.join(m.cwd, "README.md"), "# other\n");
  commitAll(m.cwd, "elsewhere");
  const dest = path.join(tmpDir("ad-map-shallow-"), "clone");
  git(path.dirname(dest), ["-c", "protocol.file.allow=always", "clone", "-q", "--depth", "1", `file://${m.cwd}`, "clone"]);
  const r = checkDrift({ cwd: dest, env: m.env, index, remainingMs: 8000 });
  assert.equal(r.state, "fresh");
});
