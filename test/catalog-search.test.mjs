// Catalog search over a built fixture tree. Every item and word here is invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { buildCatalog, packageVersion } from "../src/catalog/build/build.mjs";
import { CatalogDataError, findCatalogDir, loadIndex } from "../src/catalog/runtime/index.mjs";
import { UNPACKED_MAX } from "../src/catalog/runtime/packed.mjs";
import { loadCatalogData } from "../src/catalog/runtime/recommend.mjs";
import { nearness } from "../src/catalog/runtime/near.mjs";
import { SEARCH, SearchInputError, search } from "../src/catalog/runtime/search.mjs";
import { stem } from "../src/catalog/runtime/tokens.mjs";
import { CATALOG_DIR, makeBundle, makeItem, tempDir, writeCatalog } from "../testkit/catalog-tree.mjs";
import { acceptedCopy } from "../testkit/catalog-serve.mjs";

const VERSION = "9.9.9";

/** An item whose searchable words are only the ones given. */
function item(id, { about = id.replace(/-/g, " "), body, ...over } = {}) {
  return makeItem(id, {
    title: id.replace(/-/g, " "),
    summary: `Notes. Use when ${about}.`,
    description: `Use when ${about}.`,
    use_when: [about],
    keywords: ["zzz"],
    not_for: [{ text: "other matters", use: null }],
    ...over,
  }, { body: body ?? `# ${id}\n\nPlain text.` });
}

const deprecated = { status: "deprecated", status_reason: "stale-unverified", status_since: "2026-12-20", retire_not_before: "2027-06-01" };

function built(t, items, { synonyms, near, phrases, bundles } = {}) {
  const src = writeCatalog(tempDir(t), { items, bundles, ...(synonyms || near || phrases ? { files: { "synonyms.json": { schema: 1, pairs: synonyms ?? [], ...(near ? { near } : {}), ...(phrases ? { phrases } : {}) } } } : {}) });
  return buildCatalog(src, { version: VERSION });
}

function writeOut(t, files) {
  const dir = tempDir(t);
  for (const [name, bytes] of files) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), bytes);
  }
  return dir;
}

/** Unrelated items, so that a searched word is rarer than the whole catalog, as in a real one. */
const others = () => Array.from({ length: 24 }, (_, i) => item(`other-${String(i).padStart(2, "0")}`, {
  about: "a quiet field",
  category: "test",
  sub: ["tdd-and-suites", "stack-test-kits", "verification"][i % 3],
}));

const open = (t, items, opts) => loadIndex(writeOut(t, built(t, items, opts).files), { version: VERSION });
const ids = (answer) => answer.cards.map((c) => c.id);
const find = (index, query, opts = {}) => search(index, { query, ...opts });

test("the loader verifies what it reads and refuses damaged or other-version data", (t) => {
  const dir = writeOut(t, built(t, [item("lamp-wick")]).files);
  const index = loadIndex(dir, { version: VERSION });
  assert.equal(index.rows.length, 1);
  assert.equal(index.item("lamp-wick").meta.id, "lamp-wick");
  assert.equal(index.item("no-such-item"), null);
  assert.throws(() => loadIndex(dir, { version: "1.0.0" }), CatalogDataError);

  fs.appendFileSync(path.join(dir, "shards", "debug.jsonl.gz"), " ");
  assert.throws(() => loadIndex(dir).item("lamp-wick"), /catalog data is damaged.*shards\/debug\.jsonl\.gz/s);
  fs.appendFileSync(path.join(dir, "rows.jsonl"), " ");
  assert.throws(() => loadIndex(dir), /catalog data is damaged.*rows\.jsonl/s);
});

/** Writes `bytes` as the data file `name` and lists its hash, as a hostile copy of the data would. */
function swap(dir, name, bytes) {
  fs.writeFileSync(path.join(dir, name), bytes);
  const at = path.join(dir, "catalog.json");
  const manifest = JSON.parse(fs.readFileSync(at, "utf8"));
  manifest.files[name] = crypto.createHash("sha256").update(bytes).digest("hex");
  fs.writeFileSync(at, JSON.stringify(manifest));
}

test("a packed file that is cut short, is not one, or unpacks past the cap is refused", (t) => {
  const files = built(t, [item("lamp-wick")]).files;
  const shard = "shards/debug.jsonl.gz";
  const over = gzipSync(Buffer.alloc(UNPACKED_MAX + 1, "\n"));
  // Two streams in one file, each inside the cap on its own.
  const joined = Buffer.concat([gzipSync(Buffer.alloc(9 * 1024 * 1024, "\n")), gzipSync(Buffer.alloc(9 * 1024 * 1024, "\n"))]);
  for (const [what, bytes] of [["cut short", files.get(shard).subarray(0, 40)], ["plain text", Buffer.from("{}\n")], ["over the cap", over], ["over it in two streams", joined]]) {
    const dir = writeOut(t, files);
    swap(dir, shard, bytes);
    assert.throws(() => loadIndex(dir).item("lamp-wick"), /catalog data is damaged.*shards\/debug\.jsonl\.gz/s, what);
  }
  const dir = writeOut(t, files);
  swap(dir, "postings.json.gz", over);
  assert.throws(() => loadIndex(dir), /catalog data is damaged.*postings\.json\.gz/s);
});

test("the cap is on what all the packed files unpack to, not on each alone", (t) => {
  const files = built(t, [item("lamp-wick")]).files;
  const dir = writeOut(t, files);
  // Each file still parses: white space around JSON, and blank lines between records, mean nothing.
  const padded = (name) => gzipSync(Buffer.concat([gunzipSync(files.get(name)), Buffer.alloc(9 * 1024 * 1024, "\n")]));
  for (const name of ["postings.json.gz", "shards/debug.jsonl.gz"]) swap(dir, name, padded(name));
  const index = loadIndex(dir);
  assert.throws(() => index.item("lamp-wick"), /catalog data is damaged.*shards\/debug\.jsonl\.gz/s);
});

test("a listed item's description is read out of its packed shard", (t) => {
  const dir = writeOut(t, built(t, [item("lamp-wick", { delivery: "listed" })]).files);
  assert.match(loadCatalogData(dir).items.get("lamp-wick").description, /\S/);
});

test("the data folder is the first one of the running version", (t) => {
  const files = built(t, [item("lamp-wick")]).files;
  const good = writeOut(t, files);
  const empty = tempDir(t);
  assert.equal(findCatalogDir([undefined, empty, good], { version: VERSION }), good);
  assert.throws(() => findCatalogDir([empty, good], { version: "1.0.0" }), (e) => e instanceof CatalogDataError && e.message.includes(good) && e.message.includes(VERSION) && e.message.includes(empty));
});

test("a title hit outranks a body hit", (t) => {
  const index = open(t, [item("aaa-first", { body: "# x\n\nA lantern is mentioned here." }), item("lantern-care")]);
  assert.deepEqual(ids(find(index, "lantern")), ["lantern-care", "aaa-first"]);
});

test("tier priors order equal matches and experimental items stay hidden unless asked", (t) => {
  const same = { about: "a kettle whistles", title: "kettle notes" };
  const index = open(t, [item("kettle-b", { ...same, tier: "curated" }), item("kettle-c", { ...same, tier: "core" }), item("kettle-a", { ...same, tier: "experimental" })]);
  assert.deepEqual(ids(find(index, "kettle whistles")), ["kettle-c", "kettle-b"]);
  assert.deepEqual(ids(find(index, "kettle whistles", { include: ["experimental"] })), ["kettle-c", "kettle-b", "kettle-a"]);
  assert.deepEqual(ids(find(index, "kettle whistles", { experimental: true })), ["kettle-c", "kettle-b", "kettle-a"]);
});

test("only accepted items are searched; deprecated ones show with a warning when asked; retired never", (t) => {
  const about = "a gate creaks";
  const index = open(t, [
    item("gate-live", { about }),
    item("gate-old", { about, ...deprecated }),
    item("gate-draft", { about, status: "proposed", since: null }),
    item("gate-gone", { about, status: "retired", status_reason: "wrong", status_since: "2026-12-20" }),
  ]);
  assert.deepEqual(ids(find(index, "gate creaks")), ["gate-live"]);
  const all = find(index, "gate creaks", { include: ["deprecated"] });
  assert.deepEqual(ids(all), ["gate-live", "gate-old"]);
  assert.equal(all.cards[1].warning, "deprecated");
  assert.equal(all.cards[0].warning, undefined);
});

test("kind, category, stack and field are hard filters; project facts and installs only boost", (t) => {
  const about = "a sail tears";
  const index = open(t, [
    item("sail-any", { about }),
    item("sail-react", { about, tags: { phase: ["verify"], stack: ["react"], field: ["web"], scope: "generic", form: [] } }),
    item("sail-rule", { about, kind: "rule", category: "test", sub: "tdd-and-suites", also: [] }),
    item("sail-also", { about, also: ["test"] }),
  ]);
  const got = (opts) => ids(find(index, "sail tears", opts)).sort();
  assert.deepEqual(got({ kind: "rule" }), ["sail-rule"]);
  assert.deepEqual(got({ category: "test" }), ["sail-also", "sail-rule"]);
  assert.deepEqual(got({ stack: ["python"] }), ["sail-also", "sail-any", "sail-rule"]);
  assert.deepEqual(got({ field: ["web"] }), ["sail-react"]);
  assert.equal(got({ facts: { stack: ["python"] } }).length, 4);
  assert.equal(ids(find(index, "sail tears", { facts: { stack: ["react"] } }))[0], "sail-react");
  assert.equal(ids(find(index, "sail tears", { installed: ["sail-rule"] }))[0], "sail-rule");
});

test("an exact id or title sorts first", (t) => {
  const index = open(t, [item("rope-knot", { tier: "experimental" }), item("rope-knot-guide", { tier: "core", about: "rope knot rope knot" })]);
  for (const q of ["rope-knot", "Rope Knot"]) assert.equal(ids(find(index, q, { experimental: true }))[0], "rope-knot", q);
});

test("at most 3 of one kind stand in the top 8, unless a kind is asked for", (t) => {
  const about = "a drum rattles";
  const items = [
    ...Array.from({ length: 9 }, (_, i) => item(`drum-skill-${i}`, { about: "drum rattles drum rattles" })),
    ...["rule", "rule", "template", "reference", "learning"].map((kind, i) => item(`drum-${kind}-${i}`, { about, kind, sub: "gotchas", not_for: undefined })),
  ];
  const index = open(t, [...items, ...others()]);
  const top = find(index, "drum rattles", { limit: 14 }).cards.slice(0, 8);
  assert.equal(top.filter((c) => c.kind === "skill").length, 3);
  assert.equal(find(index, "drum rattles", { kind: "skill" }).cards.filter((c) => c.kind === "skill").length, 9);
});

test("the shortlist is cut at 55 percent of the top score, with 5 to 10 cards or the limit", (t) => {
  const strong = Array.from({ length: 12 }, (_, i) => item(`bell-strong-${String(i).padStart(2, "0")}`, { about: "bell chime" }));
  const index = open(t, [...strong, ...others()]);
  assert.equal(find(index, "bell chime").cards.length, 10);
  assert.equal(find(index, "bell chime").total, 12);
  assert.equal(find(index, "bell chime", { limit: 3 }).cards.length, 3);
  assert.equal(find(index, "bell chime", { limit: 20 }).cards.length, 12);

  const weak = (i) => item(`horn-weak-${i}`, { about: "nothing here", body: "# x\n\nOne horn in a long line of other plain words about wax, tin, felt and cord." });
  const mixed = open(t, [item("horn-call"), ...Array.from({ length: 7 }, (_, i) => weak(i)), ...others()]);
  const answer = find(mixed, "horn call");
  assert.equal(answer.total, 8);
  assert.equal(answer.cards.length, SEARCH.min);
  assert.equal(answer.cards[0].id, "horn-call");
});

test("a query nothing covers well says so and returns no nearest bad fit", (t) => {
  const index = open(t, [item("barrel-tap", { about: "the barrel leaks" }), item("cart-axle", { about: "the cart wobbles" })]);
  const none = find(index, "quantum pasta souffle barrel");
  assert.equal(none.status, "no-match");
  assert.deepEqual(none.cards, []);
  assert.equal(find(index, "submarine periscope").status, "no-match");
  assert.equal(find(index, "barrel leaks").status, "ok");
  assert.equal(find(index, "barrel leaks", { floor: { abs: 1000 } }).status, "no-match");
});

test("a query without a searchable word asks for more, and oversized input is refused", (t) => {
  const index = open(t, [item("barrel-tap")]);
  assert.equal(find(index, "a to of").status, "more-words");
  assert.equal(find(index, "").status, "more-words");
  for (const bad of [
    { query: "x".repeat(501) },
    { query: Array.from({ length: 33 }, (_, i) => `w${i}`).join(" ") },
    { query: "barrel", limit: 0 },
    { query: "barrel", limit: 21 },
    { query: "barrel", limit: 1.5 },
  ]) assert.throws(() => search(index, bad), SearchInputError, JSON.stringify(bad).slice(0, 60));
});

test("every card carries its siblings and its not-for line", (t) => {
  const index = open(t, [
    item("well-pump", { about: "the well pump stalls", siblings: [{ id: "well-rope", note: "starts from the rope instead" }], not_for: [{ text: "a frayed rope", use: "well-rope" }] }),
    item("well-rope", { about: "the well rope frays", not_for: [{ text: "a stalled pump", use: null }] }),
    item("well-note", { about: "the well needs a label", kind: "reference", not_for: undefined }),
  ]);
  const cards = Object.fromEntries(find(index, "well pump rope").cards.map((c) => [c.id, c]));
  assert.deepEqual(cards["well-pump"].siblings, ["well-rope"]);
  assert.equal(cards["well-pump"].not_for, "a frayed rope -> well-rope");
  assert.deepEqual(cards["well-rope"].siblings, []);
  assert.equal(cards["well-rope"].not_for, "a stalled pump");
  assert.equal(cards["well-note"].not_for, null);
});

/** The index with `n` more items that hold no searched word; a build caps how many items one sub-category has. */
function widened(index, n) {
  const more = Array.from({ length: n }, (_, i) => ({ ...index.byId.get("other-00"), id: `more-${i}`, title: `more ${i}` }));
  const rows = [...index.rows, ...more];
  return { ...index, rows, byId: new Map(rows.map((r) => [r.id, r])), postings: { ...index.postings, docs: [...index.postings.docs, ...more.map((r) => r.id)] } };
}

test("a chance match that passes in a small catalog is no match in a large one, a real one is found in both", (t) => {
  const small = open(t, [item("lantern-care", { about: "a wick smokes" }), ...others()]);
  const large = widened(small, 575);
  // One of the two words is about the item, and no item knows the other.
  const chance = "wick violin";
  assert.deepEqual(ids(find(small, chance)), ["lantern-care"]);
  assert.equal(find(large, chance).status, "no-match");
  // A filter that keeps few items does not make the catalog small.
  assert.equal(find(large, chance, { category: "debug" }).status, "no-match");
  for (const index of [small, large]) {
    for (const query of ["wick", "my lantern wick smokes", "lantern-care"]) assert.equal(find(index, query).cards[0]?.id, "lantern-care", query);
  }
});

test("in a large catalog a filter that hides the best match does not turn an answer into no match", (t) => {
  const large = widened(open(t, [
    item("lantern-care", { about: "a wick smokes" }),
    item("violin-lamp", { about: "a violin player needs a new wick", category: "test", sub: "verification" }),
    ...others(),
  ]), 575);
  const query = "wick violin";
  assert.equal(find(large, query).cards[0].id, "violin-lamp");
  assert.deepEqual(ids(find(large, query, { category: "debug" })), ["lantern-care"]);
  assert.deepEqual(ids(find(large, query, { where: (row) => row.id === "lantern-care" })), ["lantern-care"]);
  // What a plain search may not show does not count.
  large.byId.get("violin-lamp").tier = "experimental";
  assert.equal(find(large, query, { category: "debug" }).status, "no-match");
  assert.equal(find(large, query, { category: "debug", experimental: true }).status, "ok");
});

test("words no item knows count against an answer in a large catalog, not in a small one", (t) => {
  const small = open(t, [item("lantern-care", { about: "a wick smokes" }), ...others()]);
  const large = widened(small, 575);
  const strange = "wick smokes violin piano trumpet cello";
  assert.equal(find(large, "wick smokes violin").status, "ok");
  assert.equal(find(large, strange, { floor: { strange: 0 } }).status, "ok");
  assert.equal(find(large, strange).status, "no-match");
  assert.equal(find(small, strange).status, "ok");
  // How people talk is not a word of another field.
  assert.equal(find(large, "okay so maybe something about a wick smokes").status, "ok");
});

test("how high the best item scores speaks for an answer too", (t) => {
  const large = widened(open(t, [item("lantern-care", { about: "a wick smokes" }), ...others()]), 575);
  // Three words the item is about, and two no item knows.
  const query = "lantern wick smokes violin piano";
  assert.equal(find(large, query).cards[0]?.id, "lantern-care");
  assert.equal(find(large, query, { floor: { raw: 0 } }).status, "no-match");
});

test("2-character vocabulary words match, and a not-for cue keeps its cue word", (t) => {
  const index = open(t, [
    item("screen-pass", { about: "the ui looks off" }),
    item("pipeline-pass", { about: "the ci run is red" }),
    item("table-pass", { about: "the db is slow" }),
    item("runner-pass", { about: "a go binary panics" }),
    item("cue-only", { about: "a shed floods", body: "# x\n\n## Not for\n\nDry weather." }),
  ]);
  for (const [query, id] of [["ui", "screen-pass"], ["ci", "pipeline-pass"], ["db", "table-pass"], ["go", "runner-pass"]]) {
    assert.deepEqual(ids(find(index, query)), [id], query);
  }
  assert.ok(ids(find(index, "not for dry weather")).includes("cue-only"));
  assert.ok(index.postings.terms.not, "the cue word is indexed");
});

test("a phrase stands for another word, in each form of its verb, and its own small words do not count", (t) => {
  const items = [item("ship-note", { about: "the deploy stalls" }), item("runner-pass", { about: "a go binary panics" }), ...others()];
  const plain = open(t, items);
  const index = open(t, items, { phrases: { "go live": ["deploy"], "roll * out": ["deploy"], "roll out slowly": ["binary"] } });
  assert.equal(find(plain, "we go live").cards[0]?.id, "runner-pass");
  for (const query of ["we go live", "it goes live on monday", "we went live", "going live", "roll out", "rolling it out", "rolled them out"]) assert.equal(find(index, query).cards[0]?.id, "ship-note", query);
  assert.ok(!ids(find(index, "we go live")).includes("runner-pass"));
  // Out of order or further apart it is no phrase, and the longest one wins.
  assert.equal(find(index, "out roll").cards.length, 0);
  assert.equal(find(index, "roll the red barrel out").cards.length, 0);
  assert.equal(find(index, "roll out slowly").cards[0]?.id, "runner-pass");
  // The word itself comes before what a phrase stands for.
  assert.equal(find(open(t, [item("live-wire", { about: "a live wire" }), ...items], { phrases: { "go live": ["deploy"] } }), "go live").cards[0]?.id, "live-wire");
});

test("only a phrase with a star has room for one other word, and that word still counts", (t) => {
  const index = open(t, [item("gate-note", { about: "the login stalls" }), item("ship-note", { about: "the deploy stalls" }), item("barrel-care", { about: "a barrel leaks" }), ...others()], { phrases: { "log in": ["login"], "roll * out": ["deploy"] } });
  assert.equal(find(index, "log in").cards[0]?.id, "gate-note");
  assert.equal(find(index, "log errors in").cards.length, 0);
  assert.deepEqual(ids(find(index, "roll barrel out")).sort(), ["barrel-care", "ship-note"]);
});

test("an irregular form with a second meaning is not read as a verb", () => {
  for (const [form, plain] of [["left", "leave"], ["led", "lead"], ["saw", "see"], ["found", "find"], ["felt", "feel"], ["rose", "rise"], ["went", "go"]]) assert.notEqual(stem(form), stem(plain), form);
});

test("synonyms reach other wording at a lower weight than the word itself", (t) => {
  const items = [item("anchor-drag", { about: "the anchor drags" }), item("hook-drag", { about: "the grapnel drags" })];
  const plain = open(t, items);
  assert.equal(find(plain, "grapnel").cards.length, 1);
  const index = open(t, items, { synonyms: [["anchor", "grapnel"]] });
  assert.deepEqual(ids(find(index, "grapnel")), ["hook-drag", "anchor-drag"]);
  assert.deepEqual(ids(find(index, "anchors")), ["anchor-drag", "hook-drag"]);
});

test("near words are read both ways, one step only, and a rare one weighs no more than the word asked", (t) => {
  const items = [item("anchor-drag", { about: "the anchor drags" }), item("grapnel-drag", { about: "the grapnel drags" }), item("killick-drag", { about: "the killick drags" })];
  const index = open(t, [...items, ...others()], { near: { anchor: ["grapnel", "killick"] } });
  assert.deepEqual(ids(find(index, "anchor")), ["anchor-drag", "grapnel-drag", "killick-drag"]);
  assert.deepEqual(ids(find(index, "grapnel")), ["grapnel-drag", "anchor-drag"], "not on to the other near word");

  // "anchor" is common here and its near word is in one item: the item with the word asked still leads.
  const many = Array.from({ length: 12 }, (_, i) => item(`anchor-${i}`, { about: "the anchor holds" }));
  const common = open(t, [...many, items[1], ...others()], { near: { anchor: ["grapnel"] } });
  const found = ids(find(common, "anchor", { limit: 20, kind: "skill" }));
  assert.equal(found.length, 13);
  assert.equal(found.at(-1), "grapnel-drag");
});

test("a long body does not make an item's keywords count less, and its passing words do not answer", (t) => {
  const prose = "Plain words about other things here. ".repeat(60);
  const index = open(t, [
    item("long-one", { keywords: ["lantern"], body: `# x\n\n${prose}` }),
    item("short-one", { keywords: ["lantern"], body: "# x\n\nPlain." }),
    item("other-one", { body: `# x\n\n${prose}A lantern and a kettle hang there.` }),
    ...others(),
  ]);
  const [a, b, c] = find(index, "lantern").cards;
  assert.deepEqual([a.id, b.id, c.id], ["long-one", "short-one", "other-one"]);
  assert.equal(a.score, b.score);
  assert.ok(c.score < 0.5);
  assert.equal(find(index, "kettle hang sideways").status, "no-match", "two words in passing are chance");
});

test("an item is found by what another item's not_for says it is for", (t) => {
  const named = item("rope-splice");
  const sender = item("knot-tie", { not_for: [{ text: "joining a frayed hawser", use: "rope-splice" }] });
  assert.equal(find(open(t, [named, sender, ...others()]), "frayed hawser").cards[0]?.id, "rope-splice");
  assert.equal(find(open(t, [named, item("knot-tie"), ...others()]), "frayed hawser").status, "no-match");
});

test("words of how people talk weigh less than the words of the job", (t) => {
  const index = open(t, [item("actually-one", { about: "actually" }), item("mitre-one", { about: "mitre" }), ...others()]);
  assert.deepEqual(ids(find(index, "actually mitre")), ["mitre-one", "actually-one"]);
});

test("words that stand near each other in the request and in an item find it before one that has them apart", (t) => {
  // The same words as often in both, so only their places differ.
  const apart = item("spar-ash", { about: "the bent rope sways on the boat sail mast" });
  const near = item("spar-yew", { about: "the bent mast sways on the boat sail rope" });
  const index = open(t, [apart, near, ...others()]);
  assert.equal(find(index, "bent mast").cards[0].id, "spar-yew");
  assert.equal(find(index, "mast that is bent").cards[0].id, "spar-yew", "in either order");
  const blind = { ...index, postings: { ...index.postings, lines: index.postings.docs.map(() => []) } };
  assert.equal(find(blind, "bent mast").cards[0].id, "spar-ash", "on their words alone they are equal, and the id decides");
});

test("nearness counts less with each word between, up to its reach, and never across two lines", () => {
  const terms = { bent: [], mast: [], rope: [], sail: [] };
  const value = (line, words, synonyms = new Map(), options = { reach: 3, synonymWeight: 0.5 }) => nearness({ postings: { terms, lines: [line] }, synonyms }, words, () => 1, options).get(0) ?? 0;
  const [bent, mast, rope, sail] = [1, 2, 3, 4];
  assert.equal(value([bent, mast, 0], ["bent", "mast"]), 1);
  assert.equal(value([mast, bent, 0], ["bent", "mast"]), 1, "in either order");
  assert.equal(value([bent, rope, mast, 0], ["bent", "mast"]), 1 / 2);
  assert.equal(value([bent, rope, mast, 0], ["bent", "sail", "mast"]), 1 / 4, "apart in the request too");
  assert.equal(value([bent, rope, rope, rope, mast, 0], ["bent", "mast"]), 0, "out of reach");
  assert.equal(value([bent, 0, mast, 0], ["bent", "mast"]), 0, "two lines");
  assert.equal(value([bent, rope, mast, 0, bent, mast, 0, bent, mast, 0], ["bent", "mast"]), 1, "once an item, where they stand closest");
  assert.equal(value([bent, sail, 0], ["bent", "mast"], new Map([["mast", ["sail"]]])), 1 / 2, "a synonym stands for one of the two");
});

test("an answer counts its facets and is the same every time", (t) => {
  const about = "a mast bends";
  const index = open(t, [item("mast-b", { about }), item("mast-a", { about }), item("mast-rule", { about, kind: "rule", category: "test", sub: "tdd-and-suites" })]);
  const answer = find(index, "mast bends");
  assert.deepEqual(answer.facets, { category: { debug: 2, test: 1 }, kind: { rule: 1, skill: 2 }, stack: { any: 3 } });
  assert.equal(JSON.stringify(find(index, "mast bends")), JSON.stringify(answer));
  const tied = ids(answer).filter((id) => id !== "mast-rule");
  assert.deepEqual(tied, ["mast-a", "mast-b"], "ties break by id");
});

test("the grep fallback lists every live item once, in its category file", (t) => {
  const { fallback } = built(t, [
    item("well-pump", { siblings: [{ id: "well-rope", note: "starts from the rope instead" }], links: { next: ["mast-rule"] } }),
    item("well-rope", { ...deprecated, summary: "Rope | pulley. Use when it frays." }),
    item("well-gone", { status: "retired", status_reason: "wrong", status_since: "2026-12-20" }),
    item("mast-rule", { kind: "rule", category: "test", sub: "tdd-and-suites" }),
  ], { bundles: [makeBundle("yard-set", ["well-pump"], { fit: { stack: ["react"], field: ["software"] } })] });
  assert.deepEqual([...fallback.keys()].sort(), ["idx-debug.md", "idx-test.md", "shelves.md"]);
  const debug = fallback.get("idx-debug.md");
  const rows = debug.split("\n").filter((l) => l.startsWith("| well-"));
  assert.equal(rows.length, 2);
  assert.match(rows[0], /^\| well-pump \| skill \| curated \| .* \| well-rope; next: mast-rule \|$/);
  assert.match(rows[1], /^\| well-rope \| skill \| curated, deprecated \| Rope \\\| pulley\. .* \| - \|$/);
  assert.ok(debug.includes("| id | kind | tier | summary | siblings |"));
  const shelves = fallback.get("shelves.md");
  assert.ok(shelves.includes("idx-debug.md") && shelves.includes("idx-test.md") && !shelves.includes("idx-build.md"));
  assert.match(shelves, /^- react: yard-set$/m);
});

test("a fallback file over its cap stops the build", (t) => {
  const name = (i) => `long-invented-item-name-number-${String(i % 60).padStart(2, "0")}`;
  const items = Array.from({ length: 60 }, (_, i) => item(name(i), {
    category: "test",
    sub: ["tdd-and-suites", "stack-test-kits", "verification", "traps", "browser-and-real-user"][i % 5],
    summary: "word ".repeat(39).trim(),
    siblings: [1, 2, 3].map((n) => ({ id: name(i + n), note: "starts from another place instead" })),
    links: { next: [4, 5, 6, 7].map((n) => name(i + n)) },
    title: `a rather long invented title number ${i}`,
    kind: "reference",
    not_for: undefined,
  }));
  assert.throws(() => built(t, items), /CK-93 idx-test\.md: .* bytes \(at most 20480\)/);
});

// The floor reads the match itself: a project fact or an installed item only re-orders.
test("a lifted card that covers little of the query does not empty the answer", (t) => {
  const q = { query: "barrel hoop leak" };
  const lift = { facts: { stack: ["react", "nextjs"] }, installed: ["barrel-paint"] };
  const paint = item("barrel-paint", {
    title: "barrel barrel barrel",
    body: "# barrel\n\nBarrel barrel.",
    tags: { phase: ["verify"], stack: ["react", "nextjs"], field: ["web"], scope: "generic", form: [] },
  });
  // In the first index the full match is the best lexical hit; in the second the one-word card outscores it.
  for (const [name, padding, first] of [
    ["full match first", 0, "plain-ring"],
    ["one word first", 80, "barrel-paint"],
  ]) {
    // One word of the match stands in its use_when: body prose alone weighs too little to lead.
    // In the second index that field is long, so the word weighs less than the other card's.
    const ring = item("plain-ring", { use_when: [`hoop${padding ? " among a dozen other plain words of wax tin felt cord rope clay sand" : ""}`], body: `# ring\n\n${"Plain words about other things here. ".repeat(padding)}Barrel hoop leak.` });
    const index = open(t, [ring, paint, ...others()]);
    for (const opts of [{}, { facts: lift.facts }, { installed: lift.installed }, lift]) {
      const answer = search(index, { ...q, ...opts });
      assert.equal(answer.status, "ok", `${name} ${JSON.stringify(opts)}`);
      assert.ok(ids(answer).includes("plain-ring"), `${name} ${JSON.stringify(opts)}`);
    }
    assert.equal(search(index, q).cards[0].id, first, name);
    assert.equal(search(index, { ...q, ...lift }).cards[0].id, "barrel-paint", "the lift still orders");
  }
});

// Every item of the repository, as if reviewed: question and politeness words must not pick one.
test("question and politeness words decide nothing", (t) => {
  const all = fs.readdirSync(path.join(CATALOG_DIR, "items")).flatMap((c) => fs.readdirSync(path.join(CATALOG_DIR, "items", c)));
  const version = packageVersion();
  const index = loadIndex(acceptedCopy(t, { ids: all, version }), { version });
  const find = (query) => search(index, { query });
  const [polite, plain] = ["can you help me please debug why my app keeps crashing", "debug my app keeps crashing"].map(find);
  assert.deepEqual(polite, plain);
  assert.equal(find("how do I change many files with a script").cards[0]?.id, "safe-scripted-edits");
  assert.equal(find("can you please help me").status, "more-words");
  for (const query of ["what is the weather like please", "how do I cook rice", "why is my tax bill so high", "i want to get a new passport", "need help planning a wedding menu"]) {
    assert.equal(find(query).status, "no-match", query);
  }
});
