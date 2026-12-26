// The catalog's data files and its closed schema: unknown keys fail at every depth.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { KINDS, validateBundle, validateMeta, validateRenames } from "../src/catalog/build/schema.mjs";
import { RESERVED, RESERVED_HOST, RESERVED_MEMORY } from "../src/catalog/build/reserved.mjs";
import { HOSTS, NEEDS, commandForm, installRoot, needSupport, skillRoots } from "../src/catalog/runtime/hosts.mjs";
import * as personal from "../scripts/check-flows-personal.mjs";
import { CATALOG_DIR, makeBundle, makeMeta } from "../testkit/catalog-tree.mjs";
import { capFindings } from "../src/catalog/build/caps.mjs";

const read = (name) => JSON.parse(fs.readFileSync(path.join(CATALOG_DIR, name), "utf8"));
const messages = (findings) => findings.map((f) => `${f.rule} ${f.message}`).join("\n");
const ok = (meta) => assert.equal(messages(validateMeta(meta)), "");
const bad = (meta, rule, re) => {
  const found = validateMeta(meta);
  assert.ok(found.some((f) => f.rule === rule && re.test(f.message)), `expected ${rule} ${re}, got:\n${messages(found) || "nothing"}`);
};

/** A meta with every optional object present, so every depth has something to poison. */
const full = () => makeMeta("orchard-check", {
  also: ["test"],
  status_reason: null, status_since: null, retire_not_before: null, replaced_by: null,
  freshness: { class: "method", review_every_days: 365, verify_hint: "count again", verified_against: [{ what: "host", range: "1.x" }], sources: [{ url: "https://example.invalid/a", facts: "a fact" }] },
  params: ["test command"],
  needs: ["shell"],
  gate: [],
  paths: ["**/*.tsx"],
  siblings: [{ id: "basket-loop", note: "use when the count is late" }],
  links: { requires: [], pairs_with: ["basket-loop"], next: [], learnings: [], templates: [], agents: [], supersedes: [] },
  parent: null,
  provenance: {
    origin: "adapted", written: "fresh", license: "MIT", lineage: ["0a1b2c3d"], parents: 1, derived_from: [],
    upstream: [{ name: "Example Project", url: "https://example.invalid/p", path: "a/b", commit: "a".repeat(40), license: "MIT", copyright: "Copyright Example", modified: true, checked: "2026-12-20" }],
    ideas_only: null, reviewed_on: "2026-12-20", note: "Written fresh.",
  },
  snippets: [{ ref: "extra.md", lang: "js", lines: 30, purpose: "copy it", power: "read-only", reviewed_on: "2026-12-20" }],
  eval: { trigger: "evals/trigger.json", cases: 8, last: null, tier_reached: 1 },
});

test("the taxonomy has a place for conversion, plans, comparisons, doc upkeep, handoffs, briefs, standards and sources", () => {
  const taxonomy = read("taxonomy.json");
  const places = [
    "growth/conversion-and-pricing", "growth/measurement-and-tests", "discover/planning", "discover/product-comparison", "record/doc-upkeep",
    "record/handoffs", "media/briefs-and-scripts", "build/standards-and-pitfalls", "writing/sources-and-fact-checks",
    // Stays while drafts still name it.
    "marketing/conversion-and-analytics",
  ];
  for (const place of places) {
    const [category, id] = place.split("/");
    const sub = taxonomy.categories[category]?.subs[id];
    assert.ok(sub?.title && sub?.blurb, place);
  }
  assert.equal(taxonomy.categories.growth.shelf, "communicate-and-grow");
  assert.deepEqual(capFindings({ taxonomy, items: [] }), []);
});

test("the data files parse and hold the counted vocabulary and taxonomy", () => {
  const taxonomy = read("taxonomy.json");
  const categories = Object.values(taxonomy.categories);
  assert.equal(taxonomy.shelves.length, 6);
  assert.equal(categories.length, 22);
  assert.equal(categories.reduce((n, c) => n + Object.keys(c.subs).length, 0), 117);
  assert.deepEqual(taxonomy.shelves.flatMap((s) => s.categories).sort(), Object.keys(taxonomy.categories).sort());
  for (const [id, c] of Object.entries(taxonomy.categories)) assert.ok(taxonomy.shelves.find((s) => s.id === c.shelf).categories.includes(id), id);
  const vocab = read("vocab.json");
  assert.equal(vocab.stack.length, 51);
  assert.ok(vocab.stack.includes("any"));
  assert.equal(vocab.field.length, 18);
  assert.equal(vocab.phase.length, 9);
  assert.equal(vocab.form.length, 15);
  assert.deepEqual(vocab.needs, [...NEEDS]);
  for (const list of [vocab.stack, vocab.field, vocab.phase, vocab.form]) assert.equal(new Set(list).size, list.length);
  assert.deepEqual(read("renames.json"), {});
  assert.equal(read("detect-rules.json").schema, 1); // its rows are checked in catalog-detect.test.mjs
  const { near, phrases, ...synonyms } = read("synonyms.json");
  assert.deepEqual(synonyms, { schema: 1, pairs: [["db", "database"], ["prod", "production"], ["broken", "failing"]] });
  // Single words in order, each pair once: a phrase or a repeat would do nothing at search time.
  assert.deepEqual(Object.keys(near), Object.keys(near).sort());
  const seen = new Set();
  for (const [word, others] of Object.entries(near)) {
    for (const other of others) {
      assert.match(`${word} ${other}`, /^[a-z0-9]{2,} [a-z0-9]{2,}$/);
      const key = [word, other].sort().join(" ");
      assert.ok(word !== other && !seen.has(key), key);
      seen.add(key);
    }
  }
  // A phrase is two words or more, at most one star between two of them, and stands for single words.
  assert.deepEqual(Object.keys(phrases), Object.keys(phrases).sort());
  for (const [phrase, others] of Object.entries(phrases)) {
    assert.match(phrase, /^[a-z]+( [a-z]+)*( \*)?( [a-z]+)+$/);
    assert.ok(others.length && new Set(others).size === others.length, phrase);
    for (const other of others) assert.match(other, /^[a-z0-9]{2,}$/, phrase);
  }
});

test("a valid meta passes, small and full", () => {
  ok(makeMeta());
  ok(full());
  for (const kind of KINDS.filter((k) => !["skill", "workflow", "preset", "agent"].includes(k))) {
    ok(makeMeta("orchard-note", { kind, description: undefined, use_when: undefined, not_for: undefined }));
  }
});

test("closed keys at every depth", () => {
  const paths = [];
  const walk = (value, at) => {
    if (Array.isArray(value)) value.forEach((v, i) => walk(v, [...at, i]));
    else if (value && typeof value === "object") {
      paths.push(at);
      for (const [k, v] of Object.entries(value)) walk(v, [...at, k]);
    }
  };
  walk(full(), []);
  assert.ok(paths.length >= 12, "the fixture reaches every nested object");
  for (const at of paths) {
    const meta = full();
    let node = meta;
    for (const k of at) node = node[k];
    node.surprise = "x";
    bad(meta, "CK-20", /unknown key surprise/);
  }
});

test("enums, the reserved asset kind and derived keys are refused", () => {
  bad(makeMeta("x-item", { kind: "asset" }), "CK-20", /kind/);
  bad(makeMeta("x-item", { kind: "bundle" }), "CK-20", /kind/);
  bad(makeMeta("x-item", { schema: 2 }), "CK-20", /schema/);
  bad(makeMeta("x-item", { tier: "gold" }), "CK-20", /tier/);
  bad(makeMeta("x-item", { status: "draft" }), "CK-20", /status/);
  for (const key of ["serve", "size", "cost", "sha", "rank_prior", "has_snippets", "host_limited"]) bad(makeMeta("x-item", { [key]: "x" }), "CK-20", new RegExp(`unknown key ${key}`));
  bad(makeMeta("x-item", { tags: { phase: ["verify"], stack: ["any"], field: [], scope: "project", form: [] } }), "CK-20", /scope/);
  bad(makeMeta("x-item", { tags: { phase: ["later"], stack: ["any"], field: [], scope: "generic", form: [] } }), "CK-20", /phase/);
  bad(makeMeta("x-item", { needs: ["network"] }), "CK-24", /needs/);
  bad(makeMeta("x-item", { gate: ["careful"] }), "CK-24", /gate/);
  bad(makeMeta("x-item", { params: ["any thing"] }), "CK-24", /params/);
});

test("delivery follows the kind", () => {
  ok(makeMeta("x-item", { delivery: "listed", description: "Use when a count is wrong. Checks it." }));
  bad(makeMeta("x-item", { kind: "workflow", delivery: "listed" }), "CK-24", /delivery/);
  bad(makeMeta("x-item", { delivery: "reference" }), "CK-24", /delivery/);
  bad(makeMeta("x-item", { kind: "template", delivery: "typed" }), "CK-24", /delivery/);
});

test("required fields depend on kind and status", () => {
  for (const key of ["schema", "id", "kind", "title", "summary", "category", "sub", "tier", "status", "version", "since", "checked", "tags", "provenance", "changes", "eval", "delivery", "description", "use_when", "not_for"]) {
    bad(makeMeta("x-item", { [key]: undefined }), "CK-21", new RegExp(`${key} is required`));
  }
  ok(makeMeta("x-item", { status: "proposed", since: null }));
  bad(makeMeta("x-item", { since: null }), "CK-21", /since/);
  bad(makeMeta("x-item", { status: "deprecated" }), "CK-21", /status_reason/);
  bad(makeMeta("x-item", { status: "superseded", status_reason: "superseded", status_since: "2026-12-01", retire_not_before: "2027-03-01" }), "CK-21", /replaced_by/);
  bad(makeMeta("x-item", { tags: { phase: ["build"], stack: ["react"], field: ["web"], scope: "stack", form: [] } }), "CK-21", /freshness/);
  bad(makeMeta("x-item", { kind: "template", parent: "y-item" }), "CK-21", /parent/);
});

test("lengths, dates, versions and ASCII", () => {
  bad(makeMeta("x-item", { title: "t".repeat(61) }), "CK-22", /title/);
  bad(makeMeta("x-item", { summary: "s".repeat(201) }), "CK-22", /summary/);
  bad(makeMeta("x-item", { kind: "agent", description: `Use when ${"d".repeat(150)}` }), "CK-22", /description/);
  bad(makeMeta("x-item", { delivery: "listed", description: `Use when ${"d".repeat(200)}` }), "CK-22", /description/);
  bad(makeMeta("x-item", { use_when: [] }), "CK-22", /use_when/);
  bad(makeMeta("x-item", { keywords: Array(13).fill("k") }), "CK-22", /keywords/);
  bad(makeMeta("x-item", { keywords: ["Upper"] }), "CK-22", /keywords/);
  bad(makeMeta("x-item", { title: "A title \u2014 with a dash" }), "CK-23", /ASCII/);
  bad(makeMeta("x-item", { checked: "20-12-2026" }), "CK-23", /checked/);
  bad(makeMeta("x-item", { since: "3.6" }), "CK-23", /since/);
  bad(makeMeta("x-item", { version: 0 }), "CK-23", /version/);
  const changes = (v) => ({ v, date: "2026-12-20", note: "[text] Wording." });
  bad(makeMeta("x-item", { version: 2 }), "CK-25", /last v/);
  bad(makeMeta("x-item", { version: 6, changes: [1, 2, 3, 4, 5, 6].map(changes) }), "CK-25", /at most 5/);
});

test("bundles and renames are closed too", () => {
  assert.equal(messages(validateBundle(makeBundle("orchard-set", ["orchard-check"]))), "");
  const journey = makeBundle("orchard-path", ["orchard-check"], { form: ["journey"], steps: [{ n: 1, member: "orchard-check", in: "a basket", out: "a count", stop: "none", optional: false }] });
  assert.equal(messages(validateBundle(journey)), "");
  const poison = [
    (b) => (b.surprise = 1),
    (b) => (b.fit.surprise = 1),
    (b) => (b.detect = { weights: {}, min: 0.6, surprise: 1 }),
    (b) => (b.members[0].surprise = 1),
    (b) => (b.budget.surprise = 1),
    (b) => (b.steps[0].surprise = 1),
  ];
  for (const change of poison) {
    const b = structuredClone(journey);
    change(b);
    assert.match(messages(validateBundle(b)), /unknown key surprise/);
  }
  assert.match(messages(validateBundle(makeBundle("x-set", [], { steps: [] }))), /steps/);
  assert.equal(messages(validateRenames({ "old-id": { to: null, since: "3.6.0", reason: "retired" } })), "");
  assert.match(messages(validateRenames({ "old-id": { to: null, since: "3.6.0", reason: "retired", surprise: 1 } })), /unknown key surprise/);
  assert.match(messages(validateRenames({ "old-id": { to: 3, since: "soon", reason: "lost" } })), /to[\s\S]*since[\s\S]*reason/);
});

test("the reserved names live in one place and the personal lint still exports them", () => {
  assert.equal(personal.RESERVED, RESERVED);
  assert.equal(personal.RESERVED_HOST, RESERVED_HOST);
  assert.equal(personal.RESERVED_MEMORY, RESERVED_MEMORY);
  assert.ok(RESERVED_HOST.includes("plan") && RESERVED_MEMORY.includes("remember"));
});

test("the host table answers every need for every host, and says where skills go", () => {
  for (const [id, host] of Object.entries(HOSTS)) {
    assert.deepEqual(Object.keys(host.needs).sort(), [...NEEDS].sort(), id);
    for (const need of NEEDS) assert.ok(["yes", "partial", "probe", "unverified"].includes(needSupport(id, need)), `${id} ${need}`);
  }
  assert.throws(() => needSupport("claude-code", "network"), /network/);
  assert.equal(commandForm("claude-code", "orchard-check"), "/orchard-check");
  const home = path.join(path.sep, "home", "someone");
  const project = path.join(path.sep, "work", "orchard");
  assert.deepEqual(skillRoots("claude-code", { scope: "project", projectDir: project }), [path.join(project, ".claude", "skills")]);
  assert.deepEqual(skillRoots("claude-code", { scope: "user", home, env: {} }), [path.join(home, ".claude", "skills")]);
});

test("each live host has one folder an install writes to, per kind and scope", () => {
  const home = path.join(path.sep, "home", "someone");
  const project = path.join(path.sep, "work", "orchard");
  const moved = path.join(path.sep, "accounts", "two");
  const [first, second] = Object.keys(HOSTS).filter((id) => HOSTS[id].live);
  const root = (id, kind, scope, env = {}) => installRoot(id, { kind, scope, home, projectDir: project, env });
  assert.equal(root(first, "skill", "project"), path.join(project, ".claude", "skills"));
  assert.equal(root(first, "skill", "user"), path.join(home, ".claude", "skills"));
  assert.equal(root(first, "skill", "user", { CLAUDE_CONFIG_DIR: moved }), path.join(moved, "skills"), "an account's own config folder");
  assert.equal(root(first, "agent", "project"), path.join(project, ".claude", "agents"));
  assert.equal(root(first, "agent", "user"), path.join(home, ".claude", "agents"));
  // The second host reads project skills from the shared folder, and user skills from its own config folder.
  const own = path.join(home, `.${second}`);
  assert.equal(root(second, "skill", "project"), path.join(project, ".agents", "skills"));
  assert.equal(root(second, "skill", "user"), path.join(own, "skills"));
  assert.equal(root(second, "skill", "user", { [`${second.toUpperCase()}_HOME`]: moved }), path.join(moved, "skills"));
  assert.equal(root(second, "agent", "user"), path.join(own, "agents"));
  assert.equal(root(second, "agent", "project"), null, "project agents load only in a trusted project");
  for (const id of Object.keys(HOSTS).filter((i) => !HOSTS[i].live)) assert.equal(root(id, "skill", "project"), null, id);
  assert.throws(() => root(first, "rule", "project"), /rule/);
});
