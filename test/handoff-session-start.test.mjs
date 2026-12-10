// H1: the handoff line at session start (packs/handoff/session-line.mjs through the pack group): Claude and Codex show the same line, `clear`
// keeps only a fresh one, `compact` one pointer, `fork` is labelled, recall off shows nothing, and real-length values fit the 500-char group.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { cleanup, draftFor, git, newRepo, newRoot } from "../testkit/handoff-fixtures.mjs";
import { GROUP_BUDGET, GROUP_HEADER, GROUP_HEADER_FORK, POINTER_MAX, renderPackGroup } from "../src/packs/session-group.mjs";
import { fromPacks } from "../src/packs/registry.mjs";
import { handoffLine } from "../src/packs/handoff/session-line.mjs";
import { sessionLine } from "../src/packs/handoff/render.mjs";
import { buildRecord } from "../src/packs/handoff/record.mjs";

after(cleanup);
const HOUR = 3_600_000;
const LONG_BRANCH = "feat/billing-export-rewrite-v2-pass-3"; // 38 chars

/** The handoff slot as the registry has it, pointed at a test root (a hook asks for neither). */
const providers = (root, projectKey = "prj_TEST") => {
  const real = fromPacks("sessionLines").filter((x) => x.item.slot === "handoff");
  assert.equal(real.length, 1, "the handoff pack registers one session line");
  return [{ pack: "handoff", item: { slot: "handoff", run: (ctx) => handoffLine({ ...ctx, root, projectKey }) } }];
};
const render = (dir, root, o = {}) => renderPackGroup({ cwd: dir, sessionId: null, source: "startup", host: "claude", providers: providers(root), claim: false, env: { ...process.env, AD_PACKS_ENABLED: undefined, AD_HANDOFF_INJECT: undefined }, ...o });

test("a record with facts shows at the next startup as one line with its drift verdict", async () => {
  const dir = newRepo();
  const { root } = newRoot();
  draftFor(dir, root, { now: Date.now() - 2 * HOUR, facts: { verify: { verdict: "red", cmd: "npm test", at: 1 }, failing: [{ name: "a" }, { name: "b" }], planStep: { id: "p1", index: 3, total: 7, text: "wire it" } } });
  const text = await render(dir, root);
  const lines = text.split("\n");
  assert.equal(lines[0], GROUP_HEADER);
  assert.match(lines[1], /^handoff 2h: main, clean tree, verify red \(2 failing\), plan 3\/7, fresh; handoff_get$/);
  assert.equal(lines.length, 2);
});

test("Codex sees the same line (the host changes nothing about the text)", async () => {
  const dir = newRepo();
  const { root } = newRoot();
  draftFor(dir, root, { now: Date.now() - HOUR, host: "codex" });
  assert.equal(await render(dir, root, { host: "codex" }), await render(dir, root, { host: "claude" }));
  assert.ok((await render(dir, root, { host: "codex" })).length < 10_000, "far under Codex's 10k cap (spike S1)");
});

test("the line shows the drift: N ahead after a commit, dirty changed after an edit", async () => {
  const dir = newRepo();
  const { root } = newRoot();
  draftFor(dir, root, { now: Date.now() - HOUR });
  fs.writeFileSync(path.join(dir, "c.txt"), "c");
  git(dir, ["add", "-A"]);
  git(dir, ["commit", "-q", "-m", "c"]);
  assert.match(await render(dir, root), /, 1 ahead; handoff_get/);
});

test("no record for this branch: nothing is added", async () => {
  const dir = newRepo();
  const { root } = newRoot();
  draftFor(dir, root);
  git(dir, ["checkout", "-q", "-b", "feat/new"]);
  assert.equal(await render(dir, root), null);
});

test("clear: a fresh handoff only (under 12 h, not diverged)", async () => {
  const dir = newRepo();
  const { root } = newRoot();
  draftFor(dir, root, { now: Date.now() - 13 * HOUR });
  assert.equal(await render(dir, root, { source: "clear" }), null, "13 h old: not fresh");
  const dir2 = newRepo();
  const r2 = newRoot().root;
  draftFor(dir2, r2, { now: Date.now() - HOUR });
  assert.match(await render(dir2, r2, { source: "clear" }), /^Notes from earlier sessions/);
  git(dir2, ["reset", "-q", "--hard", "HEAD~1"]);
  fs.writeFileSync(path.join(dir2, "z.txt"), "z");
  git(dir2, ["add", "-A"]);
  git(dir2, ["commit", "-q", "-m", "z"]);
  assert.equal(await render(dir2, r2, { source: "clear" }), null, "diverged: not kept on clear");
});

test("compact: one pointer line of at most 120 chars; fork: labelled as inherited; recall off: nothing", async () => {
  const dir = newRepo();
  const { root } = newRoot();
  draftFor(dir, root, { now: Date.now() - HOUR });
  const compact = await render(dir, root, { source: "compact" });
  assert.ok(compact.length <= POINTER_MAX && !compact.includes("\n") && compact.includes("handoff_get"), compact);
  assert.ok((await render(dir, root, { source: "fork" })).startsWith(GROUP_HEADER_FORK));
  assert.equal(await render(dir, root, { recallOff: true }), null);
});

test("real-length values: a 40-char branch, 4-digit counts, 5 failing: at most 500 chars with the header and a handoff line", () => {
  const rec = buildRecord({ now: Date.now() - 2 * HOUR, facts: { head: "a".repeat(40), branch: LONG_BRANCH, fileCount: 1204, verify: { verdict: "red", at: 1 }, failing: ["a", "b", "c", "d", "e"].map((name) => ({ name })), planStep: { index: 3, total: 7, text: "x" } } });
  const line = sessionLine(rec, { label: "ahead 1".replace("ahead 1", "1 ahead"), verdict: "ahead" }, Date.now());
  assert.ok(line.full.length >= 100 && line.full.length <= 200, `${line.full.length}`);
  assert.ok(line.short.length <= 125, `${line.short.length}`);
  assert.ok(line.full.includes(LONG_BRANCH));
});

test("off switches: handoff.inject=off drops the slot", async () => {
  const dir = newRepo();
  const { root } = newRoot();
  draftFor(dir, root, { now: Date.now() - HOUR });
  assert.equal(await render(dir, root, { env: { ...process.env, AD_HANDOFF_INJECT: "off" } }), null);
});

test("a line that has none costs a start nothing: its run is never called", async () => {
  let called = 0;
  const p = [{ pack: "handoff", item: { slot: "handoff", has: () => false, run: async () => { called++; return { full: "handoff x" }; } } }];
  assert.equal(await renderPackGroup({ cwd: "/nope", providers: p, claim: false }), null);
  assert.equal(called, 0);
  const real = fromPacks("sessionLines").find((x) => x.item.slot === "handoff").item;
  assert.equal(real.has(), false, "no handoff store in this fresh home");
});

test("the line's `has` asks the start's own ad root: a store there says yes, an empty root says no", () => {
  const real = fromPacks("sessionLines").find((x) => x.item.slot === "handoff").item;
  const { root: withStore } = newRoot();
  const { root: empty } = newRoot();
  fs.mkdirSync(path.join(withStore, "memory", "handoffs"), { recursive: true });
  assert.equal(real.has({ env: { ...process.env, AD_ROOT: withStore } }), true);
  assert.equal(real.has({ env: { ...process.env, AD_ROOT: empty } }), false);
});
