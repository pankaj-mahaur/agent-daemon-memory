// M2: the drift check reads a repository only through git-safe (verify/git-safe.mjs): a clean or smudge filter, an external diff, a textconv
// driver, an fsmonitor command and a hook that the repository's own config names run nothing, and the drift code holds no direct git spawn.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { cleanup, commitAll, git, mapped } from "../testkit/map-drift-fixtures.mjs";
import { checkDrift } from "../src/packs/map/drift.mjs";
import { mapBlock } from "../src/packs/map/block.mjs";

after(cleanup);

test("a repository that names a filter, a diff driver, an fsmonitor and a hook: the check runs none of them", { skip: process.platform === "win32" }, async () => {
  const BIG = Array.from({ length: 40 }, (_, i) => `export const line${i} = ${i};`).join("\n") + "\n";
  const m = mapped({ "src/hooks/routes.mjs": BIG });
  const marker = path.join(m.cwd, "..", "ran-something");
  const touch = `touch ${marker}`;
  fs.writeFileSync(path.join(m.cwd, ".gitattributes"), "* filter=evil diff=evil\n");
  git(m.cwd, ["config", "filter.evil.clean", touch]);
  git(m.cwd, ["config", "filter.evil.smudge", touch]);
  git(m.cwd, ["config", "diff.evil.textconv", touch]);
  git(m.cwd, ["config", "diff.external", touch]);
  git(m.cwd, ["config", "core.fsmonitor", touch]);
  git(m.cwd, ["config", "core.hooksPath", path.join(m.cwd, "hooks")]);
  fs.mkdirSync(path.join(m.cwd, "hooks"));
  fs.writeFileSync(path.join(m.cwd, "hooks", "post-index-change"), `#!/bin/sh\n${touch}\n`, { mode: 0o755 });
  // (a stale state that exercises every git call: ls-files, rev-parse, merge-base, diff -M)
  fs.mkdirSync(path.join(m.cwd, "lib"));
  fs.renameSync(path.join(m.cwd, "src/hooks/routes.mjs"), path.join(m.cwd, "lib/routes.mjs"));
  fs.writeFileSync(path.join(m.cwd, "lib/routes.mjs"), BIG.replace("line3 = 3", "line3 = 33"));
  fs.rmSync(marker, { force: true });
  // (the test's own commit overrides the config it set, so the stored content is the real content)
  const own = ["-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", "-c", "filter.evil.clean=cat", "-c", "filter.evil.smudge=cat", "-c", "diff.external="];
  git(m.cwd, [...own, "add", "-A"]);
  git(m.cwd, [...own, "commit", "-q", "-m", "move"]);
  fs.rmSync(marker, { force: true });
  const r = checkDrift(m.drift());
  assert.equal(r.state, "stale");
  assert.deepEqual(r.sections[0].changes.map((c) => c.kind), ["renamed"]);
  assert.ok((await mapBlock({ cwd: m.cwd, env: m.env })).text.includes("lib/routes.mjs"));
  assert.equal(fs.existsSync(marker), false, "the repository's own config ran something");
});

test("the drift code spawns no git of its own", () => {
  for (const f of ["drift.mjs", "block.mjs"]) {
    const src = fs.readFileSync(new URL(`../src/packs/map/${f}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /child_process|spawnSync|execFileSync|execSync|safe-spawn/, f);
  }
});
