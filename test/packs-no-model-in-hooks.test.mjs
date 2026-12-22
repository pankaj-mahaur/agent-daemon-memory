// packs-2 P0.3: nothing a pack runs on a hook path (session start, the CLI, the settings and records) calls a model or the network, and the
// pack group never breaks a session start: whatever a pack's line hook, the registry or the settings do, it adds nothing and does not throw.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderPackGroup, packGroupTail, hasPackLines } from "../src/packs/session-group.mjs";
import { PACKS, fromPacks, PACK_FIELDS } from "../src/packs/registry.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FORBIDDEN = /\bfetch\(|node:https?|node:net\b|node:dns|undici|openrouter|anthropic|openai|chat\/completions|\/v1\/messages|XMLHttpRequest|WebSocket/i;

function sources(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...sources(p));
    else if (e.name.endsWith(".mjs")) out.push(p);
  }
  return out;
}

test("no pack module calls a model or the network", () => {
  const files = sources(path.join(REPO, "src", "packs"));
  assert.ok(files.length >= 12, `${files.length} files scanned`);
  for (const f of files) assert.doesNotMatch(fs.readFileSync(f, "utf8").replace(/\/\/.*$/gm, ""), FORBIDDEN, path.relative(REPO, f));
});

test("the group reads the registry's sessionLines: the plan, handoff and map packs have a line, and the evolve pack its notice", () => {
  assert.ok(PACK_FIELDS.includes("sessionLines"));
  assert.deepEqual(PACKS.map((p) => p.name), ["plan", "handoff", "map", "evolve", "catalog"]);
  assert.deepEqual(fromPacks("sessionLines").map((x) => x.pack), ["plan", "handoff", "map", "evolve"]);
  // The handoff line has a cheap `has`: with no handoff store a session start costs the packs nothing (no settings read, no git).
  assert.equal(typeof fromPacks("sessionLines").find((x) => x.pack === "handoff").item.has, "function");
  // The notice has a cheap `has`: false while nothing was recorded (no marker in this install's state), so the evolve pack costs a start nothing.
  assert.equal(typeof fromPacks("sessionLines").find((x) => x.pack === "evolve").item.has, "function");
  assert.equal(hasPackLines(), true);
});

test("fail-open: odd providers, a throwing getter, a null env and a bad cwd add nothing and do not throw", async () => {
  for (const providers of ["x", 7, [null], [{}], [{ pack: "p" }], [{ pack: "p", item: null }], [{ pack: "p", item: { slot: "handoff", run: 5 } }]]) {
    assert.equal(await renderPackGroup({ cwd: "/nope", providers, claim: false }), null, JSON.stringify(providers));
  }
  const trap = { pack: "p", get item() { throw new Error("getter"); } };
  assert.equal(await renderPackGroup({ cwd: "/nope", providers: [trap], claim: false }), null);
  // (an explicit empty root: the shared one may hold a parallel test's `skill-log-active` marker, which turns the evolve notice on)
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), "ad-nomodel-"));
  try {
    assert.equal(await renderPackGroup({ env: { ...process.env, AD_ROOT: empty }, claim: false }), null);
  } finally {
    fs.rmSync(empty, { recursive: true, force: true });
  }
  assert.equal(await renderPackGroup({ cwd: undefined, source: 42, sessionId: {}, env: null, providers: [{ pack: "p", item: { slot: "handoff", run: async () => ({ full: "handoff line; handoff_get" }) } }], claim: false }), null, "a null env cannot read the settings: nothing, not a throw");
  assert.equal(await packGroupTail({ opts: { cwd: "/nope" } }), null);
});
