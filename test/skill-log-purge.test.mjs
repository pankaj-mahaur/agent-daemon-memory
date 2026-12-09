// packs-2 E1 / D3: the usage log is in the stores list, so `packs` forget, purge, export-exclude and uninstall all reach it, and so do the
// skill index and the hook's scratch (state/packs).

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { skillFixture, payloads } from "../testkit/skill-log-fixtures.mjs";
import { PACK_STORES, exportExcluded, forgetProject, isExportExcluded, purgeAll, uninstallLeftovers } from "../src/packs/stores.mjs";
import { refreshTail, skillLogStep } from "../src/packs/evolve/hooks.mjs";
import { readIndex } from "../src/packs/skill-index.mjs";
import { readUsage } from "../src/packs/evolve/log.mjs";

const fixtures = [];
after(() => fixtures.forEach((f) => f.cleanup()));
async function logged() {
  const f = skillFixture();
  fixtures.push(f);
  f.skill("alpha", "Use when alpha work happens in the alpha module");
  await refreshTail({ opts: { cwd: f.project }, env: f.env });
  await skillLogStep({ input: payloads.skillTool(f, "pg", "alpha"), host: "claude", env: f.env });
  assert.equal(readUsage({ root: f.root, projectKey: f.projectKey }).events.length, 1);
  assert.ok(readIndex({ root: f.root, projectKey: f.projectKey }));
  return f;
}

test("the log store is in the stores list, as a log of the evolve pack, and export leaves it out", () => {
  const s = PACK_STORES.find((x) => x.id === "skill-usage");
  assert.ok(s);
  assert.equal(s.kind, "log");
  assert.equal(s.pack, "evolve");
  assert.ok(exportExcluded().includes(s.rel));
  assert.ok(exportExcluded().includes("state/packs"), "the index and the scratch live under state/packs");
});

test("forget a project: its log folder and its index go; another project's stay", async () => {
  const f = await logged();
  const other = await logged();
  const r = forgetProject(f.root, f.projectKey);
  assert.ok(r.removed.includes("skill-usage") && r.removed.includes("skill-index"), JSON.stringify(r));
  assert.deepEqual(r.failed, []);
  assert.equal(readUsage({ root: f.root, projectKey: f.projectKey }).events.length, 0);
  assert.equal(readIndex({ root: f.root, projectKey: f.projectKey }), null);
  assert.equal(readUsage({ root: other.root, projectKey: other.projectKey }).events.length, 1, "another project's log is untouched");
});

test("what a leftover report names after use: the log and the transient state", async () => {
  const f = await logged();
  const left = uninstallLeftovers(f.root);
  assert.ok(left.includes("memory/skill-usage") && left.includes("state/packs"), left.join(","));
});

test("purge removes the log and the transient state (index, scratch)", { skip: process.env.AD_SKL_NO_PURGE === "1" }, async (t) => {
  const f = await logged();
  const mine = path.join(f.root, "memory", "skill-usage", f.projectKey);
  assert.ok(fs.existsSync(mine));
  // Other tests share the ad root in an agent shell: a purge there would remove their data, so only a root of our own is purged.
  if (f.root !== f.env.AD_ROOT && !process.env.AD_SKL_FORCE_PURGE) return t.skip("the root is shared here (agent shell); the matrix runs the purge");
  const r = purgeAll(f.root, { key: true });
  assert.ok(r.removed.includes("skill-usage"));
  assert.equal(fs.existsSync(mine), false);
  assert.equal(fs.existsSync(path.join(f.root, "state", "packs")), false);
});

test("export never carries the log or the index", async () => {
  const f = await logged();
  assert.equal(isExportExcluded(f.root, path.join(f.root, "memory", "skill-usage", f.projectKey, fs.readdirSync(path.join(f.root, "memory", "skill-usage", f.projectKey))[0])), true);
  assert.equal(isExportExcluded(f.root, path.join(f.root, "state", "packs", "skill-index", `${f.projectKey}.json`)), true);
});
