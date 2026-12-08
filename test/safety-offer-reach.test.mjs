// The starter safety policy's offer at setup's end: where a yes couldn't take (no review
// token can be issued: an editor's terminal, tmux or ssh with no dialog), it isn't asked
// and nothing is recorded; the "own terminal" refusal has no nested parentheses.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "ad-offer-reach-"));
const { open } = await import("../src/memory/sqlite.mjs");
const { offerPolicyOnce, offerRecord } = await import("../src/memory/safety-offer.mjs");
const { ownTerminalWhy, DIALOG_TEXTS } = await import("../src/memory/dialog-code.mjs");

const opened = [];
after(() => {
  for (const h of opened) {
    try {
      h.close();
    } catch {
      // closed already
    }
  }
  fs.rmSync(ROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

let n = 0;
async function store() {
  const dir = path.join(ROOT, `s-${++n}`);
  fs.mkdirSync(dir, { recursive: true });
  const h = await open({ dbPath: path.join(dir, "episodic.db") });
  opened.push(h);
  return { h, root: path.join(dir, "ad") };
}

test("no way to accept here: no question, one line on how to turn it on, nothing recorded", async () => {
  const { h, root } = await store();
  const lines = [];
  const asked = [];
  const r = await offerPolicyOnce({
    handle: h, root, env: {}, isTTY: () => true, out: (l) => lines.push(l),
    ask: async (q) => (asked.push(q), "y"), canAccept: () => false, command: (v) => `ad ${v}`,
  });
  assert.equal(asked.length, 0, lines.join("\n"));
  assert.equal(r.asked, false);
  assert.equal(offerRecord(h), null);
  const text = lines.join("\n");
  assert.match(text, /`ad safety on` in a terminal window of its own/);
  assert.doesNotMatch(text, /\(y\/N\)|Nothing changed/);
});

test("the agent's shell is still never asked, and nothing is said or recorded (S4)", async () => {
  const { h, root } = await store();
  const lines = [];
  const r = await offerPolicyOnce({ handle: h, root, env: { AD_TOOL_SHELL: "1" }, isTTY: () => true, out: (l) => lines.push(l), ask: async () => "y", canAccept: () => true });
  assert.equal(r.asked, false);
  assert.equal(lines.length, 0);
  assert.equal(offerRecord(h), null);
});

test("a refused token after a yes reads without nested parentheses", async () => {
  const { h, root } = await store();
  const lines = [];
  await offerPolicyOnce({
    handle: h, root, env: {}, isTTY: () => true, out: (l) => lines.push(l), ask: async () => "y",
    canAccept: () => true, getToken: async () => ({ refused: DIALOG_TEXTS.noDialog }), command: (v) => `ad ${v}`,
  });
  const line = lines.find((l) => l.includes("Nothing changed"));
  assert.ok(line, lines.join("\n"));
  assert.doesNotMatch(line, /\([^)]*\(/);
  assert.equal(ownTerminalWhy("x (y)."), "this needs your own terminal: x (y).");
});
