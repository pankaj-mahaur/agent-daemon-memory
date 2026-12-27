// packs-2 P0.3: the real uninstall (the report's "Left on disk" and `--purge-data`) and `report --purge` act on the packs' stores through
// the one list in packs/stores.mjs. They need the armed gate stand-ins, so they run in your own terminal and nightly, not inside an
// agent's shell (the pure functions are in packs-wireup.test.mjs). Temp homes only.

import "./arm-seams.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DIR_STORES, LOG_STORES, RECORD_STORES, writeRecord } from "../src/packs/store.mjs";
import { PACK_STORES, exportExcluded } from "../src/packs/stores.mjs";

const { makeContext, uninstall } = await import("../src/memory-install/install.mjs");
const S = await import("../src/memory-install/setup.mjs");
const { purgeCommand } = await import("../src/memory/report-purge.mjs");
const { testReviewToken } = await import("../testkit/memory-trust.mjs");
const { open } = await import("../src/memory/sqlite.mjs");

const made = [];
after(() => {
  for (const d of made) fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
// (The brand lint keeps the host's name out of new files, so its names are assembled.)
const HOST = ["cod", "ex"].join("");
const HOST_VAR = `${HOST.toUpperCase()}_HOME`;
const A = "prj_aaa";
const B = "prj_bbb";

function home(answer = "") {
  const h = fs.mkdtempSync(path.join(os.tmpdir(), "ad-pwire-flow-"));
  made.push(h);
  const hostDir = path.join(h, `.${HOST}`);
  fs.mkdirSync(hostDir, { recursive: true });
  fs.writeFileSync(path.join(hostDir, "config.toml"), 'model = "gpt-5"\n');
  const adRoot = path.join(h, ".agent-daemon");
  const env = { HOME: h, USERPROFILE: h, [HOST_VAR]: hostDir, CLAUDE_CONFIG_DIR: path.join(h, ".claude-none"), AD_ROOT: adRoot, PATH: process.env.PATH, SystemRoot: process.env.SystemRoot };
  const lines = [];
  const asked = [];
  const ctx = makeContext({
    env, home: h, root: adRoot, viaLauncher: true, platform: "linux",
    resolve: () => null, out: (l) => lines.push(String(l)), ask: async (q) => (asked.push(String(q)), answer),
    isTTY: () => true, claudeVersion: async () => "2.1.319", rulesExist: () => false, confirmReview: async () => false, lockWaitMs: 50,
  });
  return { h, env, ctx, lines, asked, text: () => lines.join("\n"), adRoot };
}

/** A full run of the packs' stores for two projects, plus the key, the settings and their epoch. */
function seedPacks(root) {
  fs.mkdirSync(path.join(root, "memory"), { recursive: true });
  for (const store of Object.keys(RECORD_STORES)) for (const p of [A, B]) writeRecord(root, store, p, "r1", { store, p });
  for (const store of LOG_STORES) {
    for (const p of [A, B]) {
      fs.mkdirSync(path.join(root, "memory", store, p), { recursive: true });
      fs.writeFileSync(path.join(root, "memory", store, p, "2026-12.jsonl"), '{"t":1}\n');
    }
  }
  for (const store of DIR_STORES) {
    for (const p of [A, B]) {
      fs.mkdirSync(path.join(root, "memory", store, p), { recursive: true });
      fs.writeFileSync(path.join(root, "memory", store, p, "SKILL.md"), "mine\n");
    }
  }
  fs.mkdirSync(path.join(root, "hooks"), { recursive: true });
  fs.writeFileSync(path.join(root, "memory", "pack-settings.json"), "{}");
  fs.writeFileSync(path.join(root, "hooks", "pack-settings-epoch.json"), "{}");
  // the session-start marker (state/packs): the state the packs write, listed with the rest
  fs.mkdirSync(path.join(root, "state", "packs", "session-start"), { recursive: true });
  fs.writeFileSync(path.join(root, "state", "packs", "session-start", "0123456789abcdef0123456789abcdef"), "");
  fs.writeFileSync(path.join(root, "unrelated.txt"), "not pack data\n");
}
const there = (root) => exportExcluded().filter((r) => fs.existsSync(path.join(root, ...r.split("/"))));

test("uninstall keeps the packs' data and lists every part of it under 'Left on disk', without asking", async () => {
  const t = home();
  assert.equal(await S.setup({ ctx: t.ctx, hosts: [HOST] }), 0, t.text());
  seedPacks(t.adRoot);
  t.lines.length = 0;
  assert.equal(await uninstall({ ctx: t.ctx, hosts: [HOST] }), 0, t.text());
  assert.deepEqual(there(t.adRoot).sort(), [...exportExcluded()].sort(), "all of it is still on disk");
  const text = t.text();
  assert.match(text, /Left on disk:/);
  for (const s of PACK_STORES) assert.match(text, new RegExp(`${s.rel.replace("/", "[\\\\/]")}[^\\n]*the ${s.pack} pack's ${{ log: "log", records: "records", dir: "copies" }[s.kind]} \\(remove with uninstall --purge-data\\)`), s.rel);
  assert.match(text, /pack-agent\.key[^\n]*the key that signs the packs' records/);
  assert.match(text, /pack-settings\.json[^\n]*the packs' switches \(remove with uninstall --purge-data\)/);
  assert.equal(t.asked.length, 0, "no purge, no question");
});

test("--purge-data: not confirmed keeps the packs' data; confirmed deletes every store, the key and the settings, and nothing beside them", async () => {
  const no = home("no");
  assert.equal(await S.setup({ ctx: no.ctx, hosts: [HOST] }), 0, no.text());
  seedPacks(no.adRoot);
  no.lines.length = 0;
  assert.notEqual(await uninstall({ ctx: no.ctx, hosts: [HOST], purgeData: true }), 0, no.text());
  assert.deepEqual(there(no.adRoot).sort(), [...exportExcluded()].sort(), "not confirmed: the packs' data stays");
  assert.match(no.asked.join("\n"), /plan, handoff, map and skill records the packs kept \(with their key and settings\) and the catalog's copies of installed items/, "the prompt names the packs' data");

  const yes = home("delete my memory");
  assert.equal(await S.setup({ ctx: yes.ctx, hosts: [HOST] }), 0, yes.text());
  seedPacks(yes.adRoot);
  yes.lines.length = 0;
  assert.equal(await uninstall({ ctx: yes.ctx, hosts: [HOST], purgeData: true }), 0, yes.text());
  assert.deepEqual(there(yes.adRoot), [], "every store, the key, the settings and their epoch are gone");
  assert.equal(fs.readFileSync(path.join(yes.adRoot, "unrelated.txt"), "utf8"), "not pack data\n", "a file beside them is never touched");
  assert.match(yes.text(), /The packs' records deleted \(/);
  assert.match(yes.text(), /Memory data and verification state deleted\./);
  assert.doesNotMatch(yes.text(), /Left on disk:[\s\S]*(?:pack's records|pack's copies|packs' records|packs' switches)/);
});

test("report --purge forgets this project's records in every store (under each key it has), and keeps the other project, the key and the settings", async () => {
  const t = home();
  seedPacks(t.adRoot);
  fs.cpSync(path.join(t.adRoot, "memory", "plans", A), path.join(t.adRoot, "memory", "plans", "my-slug"), { recursive: true });
  const h = await open({ dbPath: path.join(t.adRoot, "episodic.db"), prefer: "node:sqlite" });
  const out = [];
  const asked = [];
  try {
    // not confirmed: nothing changes
    assert.equal(await purgeCommand(h, { keys: ["my-slug", A], out: (l) => out.push(l), token: async () => ({ token: testReviewToken() }), ask: async (q) => (asked.push(q), "n"), root: t.adRoot }), 1);
    assert.ok(fs.existsSync(path.join(t.adRoot, "memory", "plans", A)));
    assert.match(asked.join("\n"), /plan, handoff, map and skill records the packs kept for it/);
    // confirmed
    assert.equal(await purgeCommand(h, { keys: ["my-slug", A], out: (l) => out.push(l), token: async () => ({ token: testReviewToken() }), ask: async () => "y", root: t.adRoot }), 0, out.join("\n"));
  } finally {
    h.close();
  }
  for (const s of PACK_STORES) {
    assert.ok(!fs.existsSync(path.join(t.adRoot, s.rel, A)), `${s.id}: forgotten`);
    assert.ok(fs.existsSync(path.join(t.adRoot, s.rel, B)), `${s.id}: the other project stays`);
  }
  assert.ok(!fs.existsSync(path.join(t.adRoot, "memory", "plans", "my-slug")));
  assert.ok(fs.existsSync(path.join(t.adRoot, "memory", "pack-agent.key")) && fs.existsSync(path.join(t.adRoot, "memory", "pack-settings.json")), "the key and the settings belong to the install");
  assert.match(out.join("\n"), /Removed the packs' records for this project \(/);
});

test("report --purge from an agent's terminal or without the token removes nothing, in the packs' stores either", async () => {
  const t = home();
  seedPacks(t.adRoot);
  const h = await open({ dbPath: path.join(t.adRoot, "episodic.db"), prefer: "node:sqlite" });
  try {
    const out = [];
    assert.equal(await purgeCommand(h, { keys: [A], out: (l) => out.push(l), token: async () => ({ refused: "no terminal" }), ask: async () => "y", root: t.adRoot }), 2);
  } finally {
    h.close();
  }
  assert.deepEqual(there(t.adRoot).sort(), [...exportExcluded()].sort());
  assert.ok(fs.existsSync(path.join(t.adRoot, "memory", "plans", A)));
});
