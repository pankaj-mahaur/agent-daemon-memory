// packs-2 3.2 / E1L: the packs' blocks in the wrap-up brief. A pack's `briefBlocks` row answers { title, text } or null; the brief carries each
// as its own section, clipped to the row's cap; a block that throws, hangs or answers oddly adds nothing; and the evolve pack registers its row.

import { test } from "node:test";
import assert from "node:assert/strict";
import { BLOCKS_TOTAL_MAX, BLOCK_HARD_MAX, collectBriefBlocks } from "../src/packs/brief-blocks.mjs";
import { fromPacks } from "../src/packs/registry.mjs";
import { buildBrief } from "../src/wrapup/brief.mjs";

const row = (item, pack = "p") => ({ pack, item });

test("answers become blocks, in order; null, empty, odd and throwing answers add nothing", async () => {
  const out = await collectBriefBlocks({ cwd: "/x" }, [
    row({ name: "a", title: "block a", max: 50, run: async () => ({ text: "x".repeat(200) }) }),
    row({ name: "b", run: async () => null }),
    row({ name: "c", run: async () => ({ text: "   " }) }),
    row({ name: "d", run: async () => ({ text: 5 }) }),
    row({ name: "e", run: async () => { throw new Error("boom"); } }),
    row({ name: "f", run: async () => "a string" }),
    row({ name: "g", run: async (ctx) => ({ title: "own title\nwith a break", text: `cwd ${ctx.cwd}` }) }),
    row({ name: "h" }),
    null,
    { pack: "p", item: null },
  ]);
  assert.deepEqual(out.map((b) => b.name), ["a", "g"]);
  assert.ok(out[0].text.length <= 50 && /cut: over the cap/.test(out[0].text));
  assert.equal(out[1].title, "own title with a break");
  assert.equal(out[1].text, "cwd /x");
  assert.deepEqual(await collectBriefBlocks({ cwd: "/x" }, "not rows"), []);
});

test("a row's own cap cannot exceed the hard cap", async () => {
  const [b] = await collectBriefBlocks({}, [row({ name: "big", max: 10_000_000, run: async () => ({ text: "y".repeat(BLOCK_HARD_MAX * 2) }) })]);
  assert.ok(b.text.length <= BLOCK_HARD_MAX);
});

test("the brief carries a block as its own section after the places, before the transcript", () => {
  const session = { session: "bb-1", transcript: null, head: null, started: Date.now() - 1000, typed: 1, corrections: 0 };
  const brief = buildBrief({ cwd: process.cwd(), session, blocks: [{ title: "my block", text: "block line one\nblock line two" }], env: { ...process.env } });
  const i = brief.text.indexOf("## my block");
  assert.ok(i > brief.text.indexOf("## notes and places proposals may name"));
  assert.ok(i < brief.text.indexOf("## trimmed transcript"));
  assert.match(brief.text, /block line two/);
  assert.equal(buildBrief({ cwd: process.cwd(), session, env: { ...process.env } }).text.includes("## my block"), false);
});

test("the map (1,500), evolve (2,000) and catalog (400) packs each register one brief block", () => {
  const rows = fromPacks("briefBlocks");
  assert.deepEqual(rows.map((r) => [r.pack, r.item.name, r.item.max]), [["map", "map", 1500], ["evolve", "evolve", 2000], ["catalog", "catalog-drift", 400]]);
});

test("all the blocks together take at most BLOCKS_TOTAL_MAX: a block that would pass it is left out, a later small one still fits", async () => {
  const big = (n) => row({ name: n, max: BLOCK_HARD_MAX, run: async () => ({ text: "z".repeat(BLOCK_HARD_MAX - 100) }) });
  const out = await collectBriefBlocks({}, [big("one"), big("two"), row({ name: "tiny", run: async () => ({ text: "small" }) })]);
  assert.deepEqual(out.map((b) => b.name), ["one", "tiny"]);
  assert.ok(out.reduce((n, b) => n + b.text.length + b.title.length, 0) <= BLOCKS_TOTAL_MAX);
});
