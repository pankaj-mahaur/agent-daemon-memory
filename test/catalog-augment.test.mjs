// The post-apply row on skill edits: an edit of an installed catalog copy marks its ledger row, so a later update knows
// the copy is the user's now. Nothing else changes, and the proposal gets no text.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { catalogWorld } from "../testkit/catalog-wrapup.mjs";
import { KINDS, augmentsFor, STAMP_KEYS } from "../src/wrapup/kinds.mjs";
import { runAfterApply } from "../src/wrapup/apply.mjs";
import { applyInstall } from "../src/catalog/runtime/install.mjs";
import { installContext } from "../src/catalog/runtime/installed.mjs";
import { openCatalog } from "../src/catalog/runtime/serve.mjs";
import { catalogLedgerFile } from "../src/catalog/runtime/ledger.mjs";
import { adRoot } from "../src/ad-root.mjs";

const { world, project: P } = catalogWorld("ad-catalog-augment-");

beforeEach(async () => {
  await world.reset();
  fs.rmSync(path.join(P, ".claude"), { recursive: true, force: true });
  for (const f of ["catalog-base", "ledger-catalog.json"]) fs.rmSync(path.join(world.root, "memory", f), { recursive: true, force: true });
});

const item = () => JSON.parse(fs.readFileSync(catalogLedgerFile(adRoot()), "utf8")).items.find((r) => r.kind === "catalog-item");
const after = (kind, target) => {
  const p = { kind, target, scope: "project", append: "- one more" };
  return runAfterApply({ cwd: P, id: "x", p, scope: undefined, env: process.env, now: Date.now() }, { ok: true, text: "Updated.", ops: [] });
};

test("the row augments the two skill edit kinds after apply only, and stamps nothing", () => {
  for (const kind of ["skill-update", "skill-lesson"]) assert.ok(augmentsFor(kind, "afterApply").length >= 1, kind);
  assert.deepEqual([...STAMP_KEYS], ["gate"]);
  assert.equal(KINDS["skill-update"].pack, undefined);
});

for (const kind of ["skill-update", "skill-lesson"]) {
  test(`${kind} on an installed copy marks the ledger row; the result and the proposal keep their words`, async () => {
    await applyInstall(installContext({ index: openCatalog(), cwd: P }), { ids: ["crate-count"] });
    assert.equal(item().edited, undefined);
    fs.appendFileSync(path.join(P, ".claude", "skills", "crate-count", "SKILL.md"), "\n- one more\n");
    const r = await after(kind, "crate-count");
    assert.deepEqual(r, { ok: true, text: "Updated.", ops: [] });
    assert.equal(item().edited, true);
  });
}

test("a skill that is not the catalog's leaves no catalog state", async () => {
  const dir = path.join(P, ".claude", "skills", "my-own");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "SKILL.md"), "---\nname: my-own\n---\nbody\n");
  await after("skill-update", "my-own");
  assert.equal(fs.existsSync(catalogLedgerFile(adRoot())), false);
});
