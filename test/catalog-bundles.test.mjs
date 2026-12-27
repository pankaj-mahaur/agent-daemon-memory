// Bundles: the ones in catalog/bundles pass the bundle rules, and ranking them for a project's facts
// (weights, the half score of an unconfirmed field, detect.min, at most 3, the default one).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { scanText } from "../scripts/check-flows-personal.mjs";
import { buildCatalog } from "../src/catalog/build/build.mjs";
import { checkCatalog } from "../src/catalog/build/lint.mjs";
import { DEFAULT_BUNDLE, loadCatalogData, rankBundles, recommend, scoreBundle } from "../src/catalog/runtime/recommend.mjs";
import { CATALOG_DIR, makeBundle, makeItem, tempDir, writeCatalog } from "../testkit/catalog-tree.mjs";

const catalog = loadCatalogData();
const check = (dir) => checkCatalog(dir, { scanText, today: "2026-12-22" }).findings;
const stack = (tag, score = 1) => ({ tag, score, evidence: [] });
const field = (tag, score = 1, confirmed = true) => ({ tag, score, confirmed });
const facts = (s = [], f = []) => ({ stack: s, field: f });
const vocab = { stack: ["react", "nextjs", "web"], field: ["web", "writing"] };
const bundle = (id, weights, min, over = {}) => ({ id, fit: { stack: [], field: [] }, detect: { weights, min }, members: [{ id: `${id}-one`, why: "one" }], status: "accepted", ...over });
const ids = (ranked) => ranked.map((r) => r.bundle.id);

test("the catalog holds the default bundle and the stack bundles, each within the bundle rules", () => {
  const byId = new Map(catalog.bundles.map((b) => [b.id, b]));
  for (const id of [DEFAULT_BUNDLE, "backend", "frontend"]) assert.ok(byId.has(id), id);
  for (const b of catalog.bundles) for (const m of b.members) assert.ok(catalog.items.has(m.id), `${b.id}: ${m.id} is in catalog/items`);
  const own = new Set(catalog.bundles.map((b) => b.id));
  assert.deepEqual(check(CATALOG_DIR).filter((f) => own.has(f.id) && f.severity !== "warn"), []);
  // The two first stack bundles share nothing with each other.
  const [back, front] = ["backend", "frontend"].map((id) => byId.get(id).members.map((m) => m.id));
  assert.deepEqual(back.filter((id) => front.includes(id)), []);
});

test("CK-94: a gated member has to be optional, and 16 typed members are too many", (t) => {
  const many = Array.from({ length: 16 }, (_, i) => makeItem(`crate-step-${String.fromCharCode(97 + i)}`));
  const gated = makeItem("orchard-gated", { gate: ["consent-disclosure"] });
  const run = (bundles) => {
    const dir = path.join(tempDir(t), "catalog");
    writeCatalog(dir, { items: [...many, gated], bundles });
    return check(dir).filter((f) => f.rule === "CK-94").map((f) => `${f.id}: ${f.message}`);
  };
  assert.deepEqual(run([makeBundle("gate-set", [{ id: "orchard-gated", why: "w" }])]), ["gate-set: gated member orchard-gated must be optional"]);
  assert.deepEqual(run([makeBundle("gate-set", [{ id: "orchard-gated", why: "w", optional: true }])]), []);
  assert.match(run([makeBundle("big-set", many.map((m) => ({ id: m.meta.id, why: "w" })))]).join(), /16 typed members/);
});

test("score is the sum of weight x tag score, with an unconfirmed field at half", () => {
  const b = bundle("mixed", { nextjs: 0.6, react: 0.3, writing: 0.4 }, 0.6);
  const at = (f) => scoreBundle(b, f, vocab).score;
  assert.equal(at(facts()), 0);
  assert.equal(at(facts([stack("nextjs"), stack("react", 0.5)])), 0.75);
  assert.equal(at(facts([stack("nextjs")], [field("writing")])), 1);
  assert.equal(at(facts([stack("nextjs")], [field("writing", 1, false)])), 0.8);
});

test("a tag both axes have is read from the axis the bundle's fit names", () => {
  const onField = bundle("on-field", { web: 1 }, 0.5, { fit: { stack: [], field: ["web"] } });
  const onStack = bundle("on-stack", { web: 1 }, 0.5, { fit: { stack: ["web"], field: [] } });
  const f = facts([stack("web")], [field("web", 0.6)]);
  assert.equal(scoreBundle(onField, f, vocab).score, 0.6);
  assert.equal(scoreBundle(onStack, f, vocab).score, 1);
});

test("a bundle qualifies at detect.min, the boundary included", () => {
  const set = [bundle("field-set", { writing: 1 }, 0.3)];
  const run = (score) => ids(rankBundles(set, facts([], [field("writing", score, false)]), { vocab }));
  assert.deepEqual(run(0.6), ["field-set"]);
  assert.deepEqual(run(0.55), []);
  assert.deepEqual(ids(rankBundles([bundle("no-detect", {}, 0, { detect: undefined })], facts(), { vocab })), []);
});

test("an unconfirmed field never ranks a bundle above a confirmed stack one", () => {
  // Even a field bundle weighted to outscore it.
  const set = [bundle("words", { writing: 3 }, 0.3), bundle("app", { react: 0.6 }, 0.6)];
  const ranked = rankBundles(set, facts([stack("react")], [field("writing", 1, false)]), { vocab, installed: ["x"] });
  assert.deepEqual(ids(ranked), ["app", "words"]);
  assert.ok(ranked[1].score > ranked[0].score);
  assert.equal(ranked[1].reason, "maybe writing (unconfirmed)");
  assert.equal(ranked[0].reason, "detected react");
  // Once the user confirms it, the score decides.
  assert.deepEqual(ids(rankBundles(set, facts([stack("react")], [field("writing")]), { vocab, installed: ["x"] })), ["words", "app"]);
});

test("at most 3, the default first while nothing is installed", () => {
  const set = [
    ...["d", "b", "c", "a"].map((id) => bundle(`set-${id}`, { react: 0.6 }, 0.6)),
    bundle("set-top", { react: 0.9 }, 0.6),
    bundle(DEFAULT_BUNDLE, {}, 0, { detect: undefined }),
    bundle("set-gone", { react: 2 }, 0.6, { status: "retired" }),
  ];
  const f = facts([stack("react")]);
  assert.deepEqual(ids(rankBundles(set, f, { vocab })), [DEFAULT_BUNDLE, "set-top", "set-a"]);
  assert.deepEqual(ids(rankBundles(set, f, { vocab, installed: ["something"] })), ["set-top", "set-a", "set-b"]);
  assert.deepEqual(ids(rankBundles(set, f, { vocab, installed: ["set-top-one"] })), ["set-a", "set-b", "set-c"], "nothing left to add");
  assert.deepEqual(ids(rankBundles(set, facts(), { vocab })), [DEFAULT_BUNDLE]);
});

test("detected facts only add: no fact takes a bundle away", () => {
  const open = (f) => catalog.bundles.map((b) => scoreBundle(b, f, catalog.vocab).score);
  const before = open(facts([stack("react")]));
  const after = open(facts([stack("react"), stack("rest"), stack("python")], [field("writing", 1, false)]));
  after.forEach((score, i) => assert.ok(score >= before[i]));
});

test("a recommendation lists members, up to 12 items grouped by category, and their listing cost", () => {
  const out = recommend(facts([stack("nextjs"), stack("react"), stack("rest")], [field("web")]), catalog);
  assert.deepEqual(Object.keys(out), ["schema", "catalogVersion", "treeSha", "facts", "bundles", "items", "listingCost"]);
  assert.match(out.treeSha, /^[0-9a-f]{64}$/);
  assert.deepEqual(out.bundles.map((b) => b.id), [DEFAULT_BUNDLE, "frontend", "web-nextjs-react"]);
  const figma = out.bundles[1].members.find((m) => m.id === "figma-page");
  assert.deepEqual(figma, { id: "figma-page", kind: "preset", delivery: "typed", why: "turn a design file into a page", optional: true });
  assert.equal(out.items.length, 12);
  assert.deepEqual(out.items.map((i) => i.category), out.items.map((i) => i.category).sort());
  assert.ok(out.items.every((i) => i.reason && i.id !== "figma-page"), "an optional member is not an item");
  const listed = out.items.filter((i) => i.delivery === "listed");
  assert.equal(out.listingCost, listed.reduce((n, i) => n + catalog.items.get(i.id).description.length, 0));
  assert.ok(out.listingCost > 0);
  const some = recommend(facts(), catalog, { installed: ["bearings"] });
  assert.deepEqual(some.bundles, [], "the default is not pushed on a project that has items");
});

test("the built data gives the same recommendation as the source tree", (t) => {
  const dir = tempDir(t);
  for (const [name, bytes] of buildCatalog(CATALOG_DIR).files) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), bytes);
  }
  const f = facts([stack("django"), stack("postgres"), stack("astro")], [field("web")]);
  const { treeSha, ...built } = recommend(f, loadCatalogData(dir));
  const { treeSha: _, ...source } = recommend(f, catalog);
  assert.deepEqual(built, source);
  assert.match(treeSha, /^[0-9a-f]{64}$/);
});
