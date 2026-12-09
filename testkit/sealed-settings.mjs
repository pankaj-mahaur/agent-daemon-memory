// Test helper: write the verify settings file the way `verify config` does (sealed with the install's key), so a test
// can start from a user-set loosening. An unsigned file can only say the defaults or tighter (src/verify/settings.mjs).
import fs from "node:fs";
import path from "node:path";
import { SEAL_PURPOSE, ensureSealKey, sealRecord } from "../src/security/user-seal.mjs";

/** → the file's path. `root`: the ad root the settings are read from. */
export function writeSealedSettings(root, rec) {
  const file = path.join(root, "verify", "settings.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  ensureSealKey(root); // (what `verify config` loosening does, after the user-only gate)
  fs.writeFileSync(file, `${JSON.stringify(sealRecord(rec, SEAL_PURPOSE.verifySettings, { root }), null, 2)}\n`, { mode: 0o600 });
  return file;
}

/**
 * Test helper: the proof `verify config` gets from the user-only gate after the dialog code (security/user-only.mjs), made with
 * the gate's test stand-ins: a terminal, a terminal verdict, a dialog the user answered. The test file must import ./arm-seams.mjs.
 */
export async function userProof() {
  const { userOnlyConfirm } = await import("../src/security/user-only.mjs");
  const c = await userOnlyConfirm({ env: {}, isTTY: () => true, ancestry: () => ({ verdict: "terminal" }), dialog: async () => ({ ok: true }), out: () => {} });
  if (!c.ok) throw new Error(c.text);
  return c.proof;
}

/** Test helper: the switch's epoch pair (memory/ and hooks/), sealed, at `epoch` (self-protect-switch.mjs readEpoch). */
export function sealEpoch(root, epoch = 0) {
  ensureSealKey(root);
  const rec = `${JSON.stringify(sealRecord({ v: 1, epoch }, SEAL_PURPOSE.protectEpoch, { root }))}\n`;
  for (const file of [path.join(root, "memory", "self-protect-epoch.json"), path.join(root, "hooks", "self-protect-epoch.json")]) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, rec, { mode: 0o600 });
  }
}

/**
 * Test helper: the packs' settings file and its epoch record, sealed as `packs config` writes them (security/user-seal.mjs), so a test
 * can start from a user-set loosening (packs.enabled=off) without the dialog. → the settings file's path. `env`-less: `root` is the ad root.
 */
export function writeSealedPackSettings(root, values, epoch = 1) {
  ensureSealKey(root);
  const settings = path.join(root, "memory", "pack-settings.json");
  const epochFile = path.join(root, "hooks", "pack-settings-epoch.json");
  for (const f of [settings, epochFile]) fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(epochFile, `${JSON.stringify(sealRecord({ v: 1, epoch }, SEAL_PURPOSE.packSettingsEpoch, { root }))}\n`, { mode: 0o600 });
  fs.writeFileSync(settings, `${JSON.stringify(sealRecord({ ...values, epoch, hwm: epoch }, SEAL_PURPOSE.packSettings, { root }), null, 2)}\n`, { mode: 0o600 });
  return settings;
}
