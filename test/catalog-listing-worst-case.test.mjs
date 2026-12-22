// Listed catalog installs share one budget across project and user scope, so the worst listing stays
// under the host's cap: the plugin's 5,000, generated skills' 1,500 and the catalog's 1,200.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { LISTED_MAX, LISTED_MAX_CHARS, applyInstall, planInstall } from "../src/catalog/runtime/install.mjs";
import { GENERATED_LISTING_BUDGET } from "../src/packs/evolve/budget.mjs";
import { dataFor, everyKind, read, skillItem, world } from "../testkit/catalog-install.mjs";

const PLUGIN_BUDGET = 5000; // skill-listing-budget.test.mjs
const HOST_CAP = 8000;

const long = (id, n, over = {}) => skillItem(id, { delivery: "typed", description: `Use when ${id}. ${"w ".repeat(150)}`.slice(0, n), category: "discover", sub: "research", ...over });

/** The description characters of every skill under `dir` the model may pick. */
const listedChars = (dir) =>
  (fs.existsSync(dir) ? fs.readdirSync(dir) : []).reduce((n, name) => {
    const file = path.join(dir, name, "SKILL.md");
    if (!fs.existsSync(file)) return n;
    const text = read(file);
    return /^disable-model-invocation: true$/m.test(text) ? n : n + JSON.parse(/^description: (.*)$/m.exec(text)[1]).length;
  }, 0);

test("the worst case of the three budgets stays under the host's cap", () => {
  assert.equal(PLUGIN_BUDGET + GENERATED_LISTING_BUDGET + LISTED_MAX_CHARS, 7700);
  assert.ok(7700 < HOST_CAP);
});

test("listed installs of both scopes count against one cap; past it, or past six, is refused", async (t) => {
  const w = world(t);
  const big = Array.from({ length: 5 }, (_, i) => long(`listed-big-${i}`, 290));
  const small = Array.from({ length: 7 }, (_, i) => long(`listed-small-${i}`, 40, { sub: "orient" }));
  const data = dataFor(t, [...everyKind(), ...big, ...small], { bundles: [] });
  const ids = (list) => list.map((i) => i.meta.id);
  const sizes = big.map((i) => i.meta.description.length);
  assert.ok(sizes.every((s) => s > 240 && s <= 300));

  assert.equal((await applyInstall(w.ctx(data), { ids: ids(big.slice(0, 2)), listed: true })).done, true);
  assert.equal((await applyInstall(w.ctx(data), { ids: ids(big.slice(2, 4)), scope: "user", listed: true })).done, true);
  const over = planInstall(w.ctx(data), { ids: ids(big.slice(4)), listed: true });
  assert.match(over.refusals.join(), /listed budget: \d+ of 1200 characters/);
  assert.match(over.refusals.join(), /demote listed-big-/);
  assert.equal((await applyInstall(w.ctx(data), { ids: ids(big.slice(4)), listed: true })).done, undefined);

  const onDisk = listedChars(path.join(w.project, ".claude", "skills")) + listedChars(path.join(w.home, ".claude", "skills"));
  assert.equal(onDisk, sizes.slice(0, 4).reduce((a, b) => a + b, 0));
  assert.ok(onDisk <= LISTED_MAX_CHARS);
  // Typed installs cost nothing and are never refused for it.
  assert.equal((await applyInstall(w.ctx(data), { ids: ids(big.slice(4)) })).done, true);

  const other = world(t);
  assert.equal((await applyInstall(other.ctx(data), { ids: ids(small.slice(0, 3)), listed: true })).done, true);
  assert.equal((await applyInstall(other.ctx(data), { ids: ids(small.slice(3, 6)), scope: "user", listed: true })).done, true);
  assert.match(planInstall(other.ctx(data), { ids: ids(small.slice(6)), listed: true }).refusals.join(), new RegExp(`7 of ${LISTED_MAX} entries`));
});
