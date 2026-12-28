// packs-2 P0.3: `packs off` and a loosening `packs config` take the user-only gate and the dialog code (security/user-only.mjs).
// It needs the armed gate stand-ins, so it runs in your own terminal and nightly, not inside an agent's shell (like packs-settings-proof).

import "./arm-seams.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { packSetting, packSettingsFileNote } from "../src/packs/settings.mjs";
import { packsMain } from "../src/packs/cli.mjs";

const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-pcli-")));
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 }));
let n = 0;
const fresh = () => {
  const root = path.join(TMP, `h-${++n}`, ".agent-daemon");
  fs.mkdirSync(path.join(root, "memory"), { recursive: true });
  return { root, env: { AD_ROOT: root } };
};
const USER = { isTTY: () => true, ancestry: () => ({ verdict: "terminal", root: "alacritty" }), dialog: async () => ({ ok: true }) };
const AGENT = { isTTY: () => true, ancestry: () => ({ verdict: "agent", agent: "claude" }), dialog: async () => ({ ok: true }) };
const WRONG_CODE = { ...USER, dialog: async () => ({ ok: false, text: "that was not the code." }) };
const NO_TTY = { ...USER, isTTY: () => false };

async function run(argv, c, gate) {
  const out = [];
  const err = [];
  const code = await packsMain(argv, { out: (l) => out.push(l), err: (l) => err.push(l), env: c.env, gate, home: path.dirname(c.root), cwd: path.dirname(c.root) });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

test("packs off: refused from an agent's terminal, without a terminal and with the wrong code; with the code it is sealed and counts", async () => {
  const c = fresh();
  for (const [gate, why] of [[AGENT, /claude process/], [NO_TTY, /interactive terminal/], [WRONG_CODE, /not the code/]]) {
    const r = await run(["off"], c, gate);
    assert.equal(r.code, 2);
    assert.match(r.err, /nothing changed/);
    assert.match(r.err, why);
    assert.equal(packSetting("packs.enabled", c), "on");
  }
  assert.ok(!fs.existsSync(path.join(c.root, "memory", "pack-settings.json")));
  const ok = await run(["off"], c, USER);
  assert.equal(ok.code, 0, ok.err);
  assert.match(ok.out, /packs\.enabled=off/);
  assert.match(ok.out, /packs config packs\.enabled=on/);
  assert.equal(packSetting("packs.enabled", c), "off");
  assert.equal(packSettingsFileNote(c), null, "sealed: it counts");
  const status = JSON.parse((await run(["status", "--json"], c, USER)).out);
  assert.equal(status.enabled, false);
  // back on is tightening: free, from anywhere
  assert.equal((await run(["config", "packs.enabled=on"], c, AGENT)).code, 0);
  assert.equal(packSetting("packs.enabled", c), "on");
});

test("config: a loosening takes the dialog code once for the whole call; a tightening alone never asks", async () => {
  const c = fresh();
  let asked = 0;
  const counting = { ...USER, dialog: async () => (asked++, { ok: true }) };
  assert.equal((await run(["config", "evolve.log=off", "handoff.draft=off"], c, AGENT)).code, 0, "tightening: free, even from an agent's terminal");
  assert.equal(asked, 0);
  assert.equal((await run(["config", "evolve.log=snippets"], c, AGENT)).code, 2);
  assert.equal(packSetting("evolve.log", c), "off", "refused: unchanged");
  const r = await run(["config", "evolve.log=snippets", "evolve.research=web", "map.inject=off"], c, counting);
  assert.equal(r.code, 0, r.err);
  assert.equal(asked, 1, "one code for the call");
  assert.equal(packSetting("evolve.log", c), "snippets");
  assert.equal(packSetting("evolve.research", c), "web");
  assert.equal(packSetting("map.inject", c), "off");
  assert.equal(packSetting("handoff.draft", c), "off", "the earlier tightening is kept");
});

test("config: the environment can only tighten, and the output says so", async () => {
  const c = fresh();
  const env = { ...c.env, AD_EVOLVE_LOG: "off" };
  const out = [];
  const code = await packsMain(["config", "evolve.log=on"], { out: (l) => out.push(l), err: () => {}, env, gate: USER, home: path.dirname(c.root), cwd: path.dirname(c.root) });
  assert.equal(code, 0);
  assert.match(out.join("\n"), /evolve\.log=off \(the env says off: that is tighter, so it stays\)/);
});
