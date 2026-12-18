// M2: the index's commit is not reachable from HEAD (an amend, a rebase, a squash, a gc'd or never-fetched commit): the check still answers,
// from blob ids. A changed section is stale, an unchanged one is fresh, and there is never an error.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { cleanup, commitAll, git, mapped } from "../testkit/map-drift-fixtures.mjs";
import { checkDrift } from "../src/packs/map/drift.mjs";
import { readIndex, writeIndex } from "../src/packs/map/map-index.mjs";

after(cleanup);

test("the index's commit is gone from the repository: history unknown, the changed section is stale, the renamed file is still found", () => {
  const m = mapped();
  const rec = readIndex(m.root, m.project).record;
  const { mac, ...bare } = rec; // (writeRecord seals it again)
  writeIndex(m.root, m.project, { ...bare, head: "f".repeat(40) });
  git(m.cwd, ["mv", "src/hooks/routes.mjs", "src/hooks/router.mjs"]);
  fs.writeFileSync(path.join(m.cwd, "src/wrapup/apply.mjs"), "changed\n");
  commitAll(m.cwd, "work");
  const r = checkDrift(m.drift());
  assert.equal(r.state, "stale");
  assert.equal(r.history, "unknown");
  assert.deepEqual(r.sections[0].changes.map((c) => [c.kind, c.path]).sort(), [["modified", "src/wrapup/apply.mjs"], ["renamed", "src/hooks/routes.mjs"]]);
  assert.equal(r.sections[1].status, "fresh");
});

test("an amend or a rebase: the old commit is not an ancestor (history rewritten); a changed section is stale, a message-only amend is fresh", () => {
  const m = mapped();
  git(m.cwd, ["commit", "-q", "--amend", "-m", "same files, new message"]);
  const same = checkDrift(m.drift());
  assert.equal(same.state, "fresh");
  fs.writeFileSync(path.join(m.cwd, "bin/cli.mjs"), "changed\n");
  git(m.cwd, ["add", "bin/cli.mjs"]);
  git(m.cwd, ["commit", "-q", "--amend", "-m", "squashed with a change"]);
  const r = checkDrift(m.drift());
  assert.equal(r.history, "rewritten");
  assert.equal(r.state, "stale");
  assert.deepEqual(r.sections[1].changes, [{ kind: "modified", path: "bin/cli.mjs" }]);
});

test("an index with no commit at all, or a garbage one, is still checked", () => {
  const m = mapped();
  const { mac, ...bare } = readIndex(m.root, m.project).record;
  for (const head of [null, "not-a-sha", 42]) {
    writeIndex(m.root, m.project, { ...bare, head });
    assert.equal(checkDrift(m.drift()).state, "fresh");
  }
});
