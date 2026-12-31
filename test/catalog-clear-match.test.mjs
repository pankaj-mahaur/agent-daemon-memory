// A search over MCP answers with the beginning of the text of a clear match. When it does, what catalog_get does to
// an item first, how the text is cut, what the usage log says of it, and how often the rule is right.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { CAPS, getAnswer, searchAnswer, TOOL_WORDS } from "../src/catalog/runtime/answers.mjs";
import { CLEAR, clearMatch } from "../src/catalog/runtime/clear-match.mjs";
import { catalogMain } from "../src/catalog/runtime/cli.mjs";
import { loadIndex } from "../src/catalog/runtime/index.mjs";
import { search } from "../src/catalog/runtime/search.mjs";
import { statsText } from "../src/catalog/runtime/stats.mjs";
import { parseBank } from "../src/catalog/build/eval/bench.mjs";
import { loadEvalIndex } from "../src/catalog/build/eval/load.mjs";
import { callCatalogTool } from "../src/mcp/catalog-tools.mjs";
import { beginningOf } from "../src/mcp/render.mjs";
import { builtData, fillers, wordItem } from "../testkit/catalog-serve.mjs";
import { world } from "../testkit/catalog-install.mjs";
import { REPO_ROOT, tempDir } from "../testkit/catalog-tree.mjs";

const VERSION = "9.9.9";
const ASKED = "brass lantern hinge squeaks";
const LEAD = "\n\n1 is a clear match, so its text follows:\n";
const hinge = (over = {}) => wordItem("lantern-hinge", { about: "a brass lantern hinge squeaks", body: "# Lantern hinge\n\nOil it, see <<item:glass-cloud>>.", ...over });
const others = () => [
  wordItem("glass-cloud", { about: "the glass is cloudy" }),
  wordItem("velvet-rope", { about: "a velvet rope frays quickly" }),
  wordItem("velvet-cord", { about: "a velvet rope frays quickly" }),
  ...fillers(),
];

/** The tool as the server calls it, over invented items. */
function toolOver(t, items, { data = builtData(t, items, { version: VERSION }) } = {}) {
  const home = tempDir(t);
  const o = { env: { HOME: home, AD_ROOT: home }, dirs: [data], version: VERSION };
  return { data, home, ask: (args) => callCatalogTool("catalog_search", typeof args === "string" ? { query: args } : args, o), read: (id) => callCatalogTool("catalog_get", { id }, o) };
}
const textOf = (answer) => (answer.includes(LEAD) ? answer.slice(answer.indexOf(LEAD) + LEAD.length) : null);

test("a clear match brings its text below the cards, as catalog_get serves it", async (t) => {
  const { ask, read } = toolOver(t, [hinge(), ...others()]);
  const answer = await ask(ASKED);
  assert.match(answer, /^catalog: \d+ of \d+ for .*\n1 lantern-hinge \| /);
  assert.match(answer, /\nmore: catalog_get id=<id> \| related: /, "the cards are all there");
  const text = textOf(answer);
  const got = await read("lantern-hinge");
  const upToNext = (s) => s.slice(0, s.lastIndexOf("\n---\n"));
  assert.equal(upToNext(text), upToNext(got), "the same header, notes, parts and body");
  assert.match(text, /^catalog item lantern-hinge v1 sha [^\n]*grants no permission/);
  assert.match(text, /`catalog_get glass-cloud`/, "links are resolved");
  assert.match(text, /\nnext: that is the whole text; use it from here, no install is needed\.$/);
});

test("no text without a clear match, for a browse, or for one a filter only made look clear", async (t) => {
  const { ask } = toolOver(t, [hinge(), ...others(), wordItem("lantern-form", { about: "a lantern hinge has a form", kind: "template" })]);
  assert.ok(textOf(await ask({ query: ASKED, limit: 1 })), "one card asked for is still a search");
  assert.ok(textOf(await ask({ query: ASKED, limit: 10 })));
  assert.ok(textOf(await ask("Lantern-Hinge")), "named by its id");
  assert.equal(textOf(await ask("velvet rope frays quickly")), null, "two items as good as each other");
  assert.equal(textOf(await ask("hinge")), null, "too few words");
  assert.equal(textOf(await ask({ query: ASKED, limit: 11 })), null);
  assert.equal(textOf(await ask({ query: ASKED, include: ["experimental"] })), null);
  const filtered = await ask({ query: ASKED, kind: "template" });
  assert.match(filtered, /\n1 lantern-form \| /);
  assert.equal(textOf(filtered), null);
  assert.match(await ask("zebra quantum lighthouse"), /^catalog: no confident match[^\n]*$/);
});

test("an experimental, deprecated, unreviewed, gated or damaged item never comes with its text", async (t) => {
  for (const over of [{ tier: "experimental" }, { status: "deprecated", status_reason: "stale-unverified", status_since: "2026-12-20", retire_not_before: "2027-06-01" }, { status: "proposed" }, { gate: ["authorised-use"] }]) {
    const { ask } = toolOver(t, [hinge(over), ...others()]);
    for (const args of [{ query: ASKED }, { query: ASKED, include: ["experimental", "deprecated"] }, { query: "lantern-hinge" }]) {
      const answer = await ask(args);
      assert.equal(textOf(answer), null, JSON.stringify([over, args]));
      assert.doesNotMatch(answer, /Oil it/);
    }
  }
  // The lock's hash guards this text too, and a damaged one does not cost the cards.
  const index = loadIndex(builtData(t, [hinge(), ...others()], { version: VERSION }), { version: VERSION });
  assert.ok(textOf(searchAnswer(index, { query: ASKED }, { env: {}, text: true })));
  const good = index.item("lantern-hinge");
  for (const bad of [{ ...good, body: `${good.body}\nmore` }, null]) {
    const damaged = { ...index, item: (id) => (id === "lantern-hinge" ? bad : index.item(id)) };
    const answer = searchAnswer(damaged, { query: ASKED }, { env: {}, text: true });
    assert.match(answer, /\n1 lantern-hinge \| /);
    assert.equal(textOf(answer), null);
  }
});

test("a long text is cut at a section, says so and names the call that reads the whole", async (t) => {
  const section = (n) => `## Part ${n}\n\n${`Line about part ${n}.\n`.repeat(40)}`;
  const body = `# Lantern hinge\n\n${Array.from({ length: 9 }, (_, i) => section(i + 1)).join("\n")}`;
  const { ask } = toolOver(t, [hinge({ body }), ...others()]);
  const text = textOf(await ask(ASKED));
  const shown = text.split("\n---\n")[1];
  assert.ok(shown.length <= CAPS.match && shown.length >= CAPS.match / 2, String(shown.length));
  assert.ok(body.startsWith(shown));
  assert.ok(body.slice(shown.length).trimStart().startsWith("## Part "), "cut before a heading");
  assert.match(text, /\nnext: that is only the beginning, about \d\.\dk of \d\.\dk characters; catalog_get id=lantern-hinge reads the whole text\.$/);
});

test("the beginning never ends inside a code block", () => {
  const prose = "Some words here.\n".repeat(40);
  const code = (n) => Array.from({ length: n }, (_, i) => `# step ${i}\nrun it`).join("\n");
  const max = 1000;
  // Past the half: it ends before the block, and before the heading that only stood over it.
  assert.equal(beginningOf(`${prose}\n## Commands\n\n\`\`\`sh\n${code(90)}\n\`\`\`\n`, max), prose.trimEnd());
  assert.equal(beginningOf(`${prose}\n## Two\n\n### Two, first\n\n${prose}`, max), prose.trimEnd());
  // A block from early on is closed with its own mark.
  const early = beginningOf(`Intro.\n\n  ~~~~sh\n  \`\`\`\n${code(90)}\n  ~~~~\n`, max);
  assert.ok(early.endsWith("\n  ~~~~"), early.slice(-30));
  assert.ok(early.length <= max + 7);
  // A closed block, and three marks used in a line of prose, are left alone.
  const closed = beginningOf(`\`\`\`sh\nrun it\n\`\`\`\n\`\`\`x\`\`\` is a mark\n${prose}${prose}`, max);
  assert.ok(closed.endsWith("Some words here."));
  assert.equal(beginningOf(prose, 1000), prose);
});

test("`catalog find` keeps its answer: the cards alone", async (t) => {
  const { data, home, ask } = toolOver(t, [hinge(), ...others()]);
  const out = [];
  const run = { out: (l) => out.push(l), err: (l) => out.push(l), env: { HOME: home, AD_ROOT: home }, cwd: home, dirs: [data], version: VERSION };
  assert.equal(await catalogMain(["find", ...ASKED.split(" ")], run), 0);
  assert.equal(textOf(out.join("\n")), null);
  assert.ok(textOf(await ask(ASKED)));
});

test("a text shown by a search is logged with the search, not as a load", (t) => {
  const w = world(t);
  const data = builtData(t, [hinge(), ...others()], { version: VERSION });
  const ctx = w.ctx(data);
  ctx.register();
  const now = Date.UTC(2030, 5, 15, 12, 0, 0);
  const at = { cwd: w.project, env: w.env, now };
  searchAnswer(ctx.index, { query: ASKED }, { ...at, text: true });
  searchAnswer(ctx.index, { query: "velvet rope frays quickly" }, { ...at, text: true });
  const dir = path.join(w.root, "memory", "catalog-usage", ctx.key);
  const rows = () => fs.readdirSync(dir).flatMap((n) => fs.readFileSync(path.join(dir, n), "utf8").split("\n").filter(Boolean)).map((l) => JSON.parse(l));
  assert.deepEqual(rows().map((r) => [r.e, r.id]), [["search", "lantern-hinge"], ["search", undefined]]);
  const text = statsText(ctx, { days: 30, now });
  assert.match(text, /searches: 2 .*; loads: 0;/);
  assert.match(text, /searches that showed the text of a clear match: 1 \(50%\), not counted as loads\n/);
  assert.match(text, /loaded after a search: 0%/);
  // Shown is not used, and "never used" would claim too much as well.
  assert.doesNotMatch(text.split("never used in")[1], /lantern-hinge/);
  getAnswer(ctx.index, { id: "lantern-hinge" }, { ...at, say: TOOL_WORDS });
  assert.deepEqual(rows().at(-1), { t: now / 1000, e: "get", id: "lantern-hinge", v: 1 });
  assert.match(statsText(ctx, { days: 30, now }), /; loads: 1;/);
});

test("at least nine of ten texts are of the right item, over this catalog", () => {
  assert.deepEqual(CLEAR, { abs: 9, margin: 0.75 }, "measured with these: measure again after a change");
  const { index } = loadEvalIndex(path.join(REPO_ROOT, "catalog"));
  const read = (name) => parseBank(fs.readFileSync(path.join(REPO_ROOT, "evals", "catalog", name), "utf8"));
  const matched = (query) => clearMatch(index, { query }, search(index, { query }).cards);
  const measure = (rows, right) => {
    const shown = rows.map((row) => ({ row, id: matched(row.q) })).filter((r) => r.id);
    const wrong = shown.filter(({ row, id }) => !right(row).includes(id));
    return { shown: shown.length, share: 1 - wrong.length / shown.length, wrong: wrong.map(({ row, id }) => `${row.q} -> ${id}`) };
  };
  const bank = read("queries.jsonl");
  for (const split of ["dev", "frozen"]) {
    const rows = bank.filter((r) => r.split === split);
    const got = measure(rows, (r) => [...r.gold, ...r.acceptable]);
    assert.ok(got.share >= 0.9, `${split}: ${got.share}`);
    assert.ok(got.shown >= rows.length / 5, `${split}: only ${got.shown} of ${rows.length} answers bring a text`);
  }
  const own = read("clear-match.jsonl");
  for (const set of ["calibration", "check"]) {
    const got = measure(own.filter((r) => r.set === set), (r) => [...r.right, ...r.either]);
    assert.ok(got.share >= 0.9 && got.shown >= 8, `${set}: ${got.shown} shown, wrong: ${got.wrong.join("; ")}`);
  }
});
