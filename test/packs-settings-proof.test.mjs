// P0.2: the dialog-code path of the packs' switches (needs the armed gate stand-ins: it runs in your own terminal and nightly,
// not inside an agent's shell). A loosening takes the proof userOnlyConfirm issues; with it the value is sealed and counts.

import "./arm-seams.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { userProof } from "../testkit/sealed-settings.mjs";
import { packSetting, packSettingsFileNote } from "../src/packs/settings.mjs";
import { setPackSetting } from "../src/packs/settings-write.mjs";

const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ad-pproof-")));
after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 }));

test("a loosening: refused from an agent's terminal, taken with the user's proof, sealed and counted", async () => {
  const root = path.join(TMP, "h", ".agent-daemon");
  fs.mkdirSync(path.join(root, "memory"), { recursive: true });
  const env = { AD_ROOT: root };
  const agent = { interactive: true, ancestry: () => ({ verdict: "agent", agent: "claude" }) };
  const user = { interactive: true, ancestry: () => ({ verdict: "terminal", root: "alacritty" }) };
  const early = await userProof();
  assert.throws(() => setPackSetting("evolve.log", "snippets", { env, ...agent, proof: early }), /user's decision.*claude process/s);
  assert.throws(() => setPackSetting("evolve.log", "snippets", { env, ...user }), /needs the code from the dialog/);
  assert.throws(() => setPackSetting("evolve.log", "snippets", { env, ...user, proof: {} }), /needs the code from the dialog/);
  assert.equal(packSetting("evolve.log", { env }), "on");
  assert.equal(setPackSetting("evolve.log", "snippets", { env, ...user, proof: await userProof() }), "snippets");
  assert.equal(packSetting("evolve.log", { env }), "snippets");
  assert.equal(setPackSetting("evolve.research", "web", { env, ...user, proof: await userProof() }), "web");
  assert.equal(packSetting("evolve.research", { env }), "web");
  assert.equal(packSetting("evolve.log", { env }), "snippets", "the earlier loosening is kept");
  assert.equal(packSettingsFileNote({ env }), null);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, "hooks", "pack-settings-epoch.json"), "utf8")).epoch, 2, "one epoch step per write");
  assert.equal(setPackSetting("packs.enabled", "off", { env, ...user, proof: await userProof() }), "snippets");
  assert.equal(packSetting("packs.enabled", { env }), "off");
});
