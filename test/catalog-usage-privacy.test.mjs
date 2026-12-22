// The usage log holds ids the catalog ships and numbers, nothing else: no query, no path, no name of
// the user's own. It follows the skill usage log's switch, and `catalog stats` reads it.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { getAnswer, searchAnswer } from "../src/catalog/runtime/answers.mjs";
import { catalogMain } from "../src/catalog/runtime/cli.mjs";
import { applyInstall } from "../src/catalog/runtime/install.mjs";
import { statsText } from "../src/catalog/runtime/stats.mjs";
import { LINE_MAX, MONTH_MAX, buildLine, logUse } from "../src/catalog/runtime/usage.mjs";
import { appendUsage as appendSkillUse } from "../src/packs/evolve/log.mjs";
import { dataFor, world } from "../testkit/catalog-install.mjs";

const NOW = Date.UTC(2030, 5, 15, 12, 0, 0);
const dirOf = (w, key) => path.join(w.root, "memory", "catalog-usage", key);
const lines = (w, key) => (fs.existsSync(dirOf(w, key)) ? fs.readdirSync(dirOf(w, key)).sort().flatMap((n) => fs.readFileSync(path.join(dirOf(w, key), n), "utf8").split("\n").filter(Boolean)) : []);
/** A registered project, as ad knows one after its first write. */
const project = (w, data) => {
  const ctx = w.ctx(data);
  ctx.register();
  return { ctx, index: ctx.index, at: { cwd: w.project, env: w.env, now: NOW }, key: ctx.key };
};

test("a search and a load leave ids and numbers only", (t) => {
  const w = world(t);
  const data = dataFor(t);
  const { index, at, key } = project(w, data);
  searchAnswer(index, { query: "orchard check secretword" }, at);
  getAnswer(index, { id: "orchard-check" }, at);
  searchAnswer(index, { query: `zebra quantum lighthouse /etc/hidden ${w.project}` }, at);
  const got = lines(w, key);
  const all = got.join("\n");
  assert.doesNotMatch(all, /secretword|zebra|hidden|work|[/\\]/);
  const rows = got.map((l) => JSON.parse(l));
  assert.deepEqual(rows.map((r) => r.e), ["search", "get", "empty"]);
  for (const r of rows) {
    assert.ok(Object.keys(r).every((k) => ["t", "e", "id", "v", "n", "rk"].includes(k)), JSON.stringify(r));
    for (const v of Object.values(r)) if (typeof v === "string") assert.ok(["search", "get", "empty"].includes(v) || index.byId.has(v), v);
  }
  assert.equal(rows[1].id, "orchard-check");
  assert.ok(rows[1].rk >= 1, "the rank it had in the search just before");
  if (process.platform !== "win32") assert.equal(fs.statSync(path.join(dirOf(w, key), "2030-06.jsonl")).mode & 0o777, 0o600);
});

test("only a whole body load counts, and only one the catalog serves", (t) => {
  const w = world(t);
  const data = dataFor(t);
  const { index, at, key } = project(w, data);
  getAnswer(index, { id: "orchard-check", part: "meta" }, at);
  getAnswer(index, { id: "orchard-check", part: "related" }, at);
  assert.throws(() => getAnswer(index, { id: "my-own-skill" }, at));
  assert.deepEqual(lines(w, key), []);
});

test("an id the catalog does not ship is `other`, and a line that is too long is refused, not cut", (t) => {
  const w = world(t);
  const data = dataFor(t);
  const { index } = project(w, data);
  assert.equal(JSON.parse(buildLine({ t: 1, e: "get", id: "my-private-skill" }, index.byId)).id, "other");
  assert.equal(buildLine({ t: 1, e: "typed-something", id: "orchard-check" }, index.byId), null);
  const long = "a".repeat(LINE_MAX);
  assert.equal(buildLine({ t: 1, e: "get", id: long }, new Map([[long, {}]])), null);
  assert.ok(!("q" in JSON.parse(buildLine({ t: 1, e: "search", n: 2, query: "no", q: "no" }, index.byId))));
});

test("a month is trimmed under 1 MB and months over a year old go", (t) => {
  const w = world(t);
  const data = dataFor(t);
  const { index, at, key } = project(w, data);
  fs.mkdirSync(dirOf(w, key), { recursive: true });
  fs.writeFileSync(path.join(dirOf(w, key), "2028-01.jsonl"), "x\n");
  logUse(index, { e: "get", id: "orchard-check" }, at);
  assert.equal(fs.existsSync(path.join(dirOf(w, key), "2028-01.jsonl")), false);
  const month = path.join(dirOf(w, key), "2030-06.jsonl");
  const line = '{"t":1,"e":"search","n":1}\n';
  fs.writeFileSync(month, line.repeat(Math.ceil((1.5 * 1024 * 1024) / line.length)));
  logUse(index, { e: "get", id: "orchard-check" }, at);
  assert.ok(fs.statSync(month).size <= MONTH_MAX);
  assert.match(fs.readFileSync(month, "utf8").trimEnd().split("\n").at(-1), /"id":"orchard-check"/);
});

test("evolve.log=off and a folder ad has not met write nothing", (t) => {
  const w = world(t);
  const data = dataFor(t);
  const unmet = w.ctx(data);
  logUse(unmet.index, { e: "search", n: 1 }, { cwd: w.project, env: w.env });
  assert.equal(fs.existsSync(path.join(w.root, "memory", "catalog-usage")), false);
  const { index, key } = project(w, data);
  logUse(index, { e: "search", n: 1 }, { cwd: w.project, env: { ...w.env, AD_EVOLVE_LOG: "off" } });
  assert.deepEqual(lines(w, key), []);
});

test("an install is logged by item id", async (t) => {
  const w = world(t);
  const data = dataFor(t);
  await applyInstall(w.ctx(data), { ids: ["orchard-walk"] });
  const rows = lines(w, w.ctx(data).key).map((l) => JSON.parse(l));
  assert.deepEqual(rows.map((r) => [r.e, r.id, r.v]), [["install", "orchard-walk", 1]]);
});

test("stats names what was never used and counts searches with no confident match", async (t) => {
  const w = world(t);
  const data = dataFor(t);
  await applyInstall(w.ctx(data), { ids: ["orchard-walk", "basket-note"] });
  const { ctx, index, at, key } = project(w, data);
  fs.rmSync(dirOf(w, key), { recursive: true, force: true });
  logUse(index, { e: "search", n: 2, ids: ["orchard-check"] }, at);
  logUse(index, { e: "get", id: "orchard-check" }, at);
  logUse(index, { e: "empty", n: 0 }, { ...at, now: NOW + 3_600_000 });
  let text = statsText(ctx, { days: 30, now: NOW + 3_600_000 });
  assert.match(text, /searches: 2 /);
  assert.match(text, /no confident match: 1 \(50%\)/);
  assert.match(text, /loaded after a search: 50%/);
  assert.match(text, /from rank 1: 100%/);
  assert.match(text, /installed, never used: orchard-walk\n/);
  assert.doesNotMatch(text.split("never used in")[1], /\borchard-check\b/);

  // A typed use of an installed skill counts: it comes from the skill usage log, by name.
  assert.equal(appendSkillUse({ root: w.root, projectKey: key, mode: "on", now: NOW, rec: { k: "fire", t: NOW / 1000, skill: "orchard-walk" } }).ok, true);
  text = statsText(ctx, { days: 30, now: NOW + 3_600_000 });
  assert.doesNotMatch(text, /installed, never used/);
});

test("catalog stats is a read: it runs anywhere", async (t) => {
  const w = world(t);
  const data = dataFor(t);
  const out = [];
  const run = (argv) => catalogMain(argv, { out: (l) => out.push(l), err: (l) => out.push(l), env: { ...w.env, AD_TOOL_SHELL: "1" }, cwd: w.project, dirs: [data], version: "9.9.9" });
  assert.equal(await run(["stats"]), 0);
  assert.match(out.join("\n"), /^catalog stats/);
  assert.equal(await run(["stats", "--days", "x"]), 2);
  assert.equal(await run(["stats", "word"]), 2);
  assert.equal(fs.existsSync(path.join(w.root, "memory", "catalog-usage")), false);
});
