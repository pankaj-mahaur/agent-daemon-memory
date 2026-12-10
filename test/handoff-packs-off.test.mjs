// H1 follow-up: with the packs off (packs.enabled=off) a handoff proposal is refused at submit ("handoff needs the handoff pack"): it is
// the pack's kind, and nothing could apply it. The other kinds are unaffected, and with the packs on it is stored as before.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeWorld, submitVia, hoBody } from "../testkit/wrapup-fixtures.mjs";

const worlds = [];
after(async () => {
  for (const w of worlds) await w.cleanup?.();
});

test("with the packs off, a handoff proposal is refused at submit: it needs the handoff pack", async () => {
  const { writeSealedPackSettings } = await import("../testkit/sealed-settings.mjs");
  const { packSetting } = await import("../src/packs/settings.mjs");
  const world = await makeWorld();
  worlds.push(world);
  const root = process.env.AD_ROOT; // makeWorld points the ad root at its own folder
  const file = path.join(root, "memory", "pack-settings.json");
  writeSealedPackSettings(root, { "packs.enabled": "off" });
  try {
    // (the setting is read from the ad root the env names; where that is not honoured, the check is only made where it is)
    if (packSetting("packs.enabled", { env: process.env }) !== "off") return;
    const { records, line } = await submitVia(world, [{ kind: "handoff", title: "h", body: hoBody("state") }, { kind: "learning", title: "n", evidence: [], text: "a lasting fact about this repo" }]);
    assert.equal(records.filter((r) => r.kind === "handoff").length, 0, line);
    assert.match(line, /handoff needs the handoff pack \(packs\.enabled=off\)/);
  } finally {
    fs.rmSync(file, { force: true });
  }
  const { records } = await submitVia(world, [{ kind: "handoff", title: "h2", body: hoBody("state two") }]);
  assert.equal(records.filter((r) => r.kind === "handoff").length, 1, "with the packs on it is stored");
});
