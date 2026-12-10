// The user-only half of the packs' switches: writes <adRoot>/memory/pack-settings.json sealed with the user's signer
// (security/user-seal.mjs, purpose pack-settings). Only user-only commands import this (`packs config` and `packs off`, P0.3): the MCP
// server, the record store and every hook step read through settings.mjs and never seal. A test (packs-seal-callers) keeps it so.
//
// Loosening a switch (a value looser than its default: plan.gate warn|off, packs.enabled off, evolve.log snippets,
// evolve.research web) is the user's decision: refused from an agent's shell and without a terminal, and it takes the proof
// userOnlyConfirm issued after the dialog code. Tightening is free. Only values that already count (sealed ones, or the default and
// tighter) are carried into a new record, so a write never launders a forged value.

import { adRoot } from "../ad-root.mjs";
import { SEAL_PURPOSE, ensureSealKey, sealRecord } from "../security/user-seal.mjs";
import { isUserOnlyProof, userOnlyRefusal, USER_ONLY_TEXTS } from "../security/user-only.mjs";
import { walkInside, writeTextInside } from "./store.mjs";
import { PACK_EPOCH_FILE, PACK_SETTINGS_FILE, PACK_SETTING_DEFS, loosensPackSetting, readPackEpoch, readPackHwm, readPackSettingsFile, validValue } from "./settings.mjs";

/**
 * Set one or more switches in ONE sealed write (one epoch step, one file): either every pair is written or none is. → { key: value }.
 * `proof`: what userOnlyConfirm issued after the dialog code; a call with a loosening in it takes one.
 * `interactive`/`ancestry`: the terminal check and a test stand-in for the process-chain probe.
 */
export function setPackSettings(sets, { env = process.env, interactive = false, ancestry, proof } = {}) {
  if (!Array.isArray(sets) || !sets.length) throw new Error("no switch to set");
  const values = {};
  for (const [key, value] of sets) {
    if (!Object.hasOwn(PACK_SETTING_DEFS, key)) throw new Error(`unknown pack setting ${key} (${Object.keys(PACK_SETTING_DEFS).join(", ")})`);
    const v = validValue(key, value);
    if (v === null) throw new Error(`${key} takes ${PACK_SETTING_DEFS[key].values.join(", ")}`);
    values[key] = v;
  }
  const loosening = Object.entries(values).find(([k, v]) => loosensPackSetting(k, v));
  if (loosening) {
    const [key, v] = loosening;
    const text = !interactive
      ? USER_ONLY_TEXTS.noTty
      : userOnlyRefusal({ env, isTTY: () => interactive, ancestry }) ?? (isUserOnlyProof(proof) ? null : "it needs the code from the dialog (run `packs config` in your own terminal)");
    if (text) throw new Error(`Loosening ${key} is the user's decision: run \`packs config ${key}=${v}\` in your own terminal. (${text})`);
  }
  const root = adRoot({ env });
  // A sealed counter goes up with every write: the epoch record (hooks/) first, then the settings (memory/) carrying it. An old sealed
  // copy of the settings carries an old epoch and is no settings; a crash between the two leaves the settings behind, which reads as
  // the defaults (tighter), never looser. Both are written by the store's own writer (temp file, O_NOFOLLOW, 0600, rename).
  // Walk both folders before anything is sealed: the user-only writer makes the user key if there is none, and it must not do that through a link.
  walkInside(root, ["memory"]);
  walkInside(root, ["hooks"]);
  // (This module is user-only: `packs config` and `packs off`. It may make the signing key, past the walks above; sealRecord itself never does.)
  ensureSealKey(root);
  // (What counts now is read before the epoch goes up: afterwards the sealed file carries the old epoch and reads as nothing, which dropped the earlier loosenings.)
  const carried = readPackSettingsFile(env);
  // Never below what a sealed settings record already carried: with the epoch record gone or rolled back, the counter still moves up.
  const epoch = Math.max(readPackEpoch({ env }), readPackHwm({ env })) + 1;
  const epochRec = sealRecord({ v: 1, epoch }, SEAL_PURPOSE.packSettingsEpoch, { root });
  writeTextInside(root, ["hooks"], PACK_EPOCH_FILE, `${JSON.stringify(epochRec)}\n`, { maxBytes: 1024 });
  const next = sealRecord({ ...carried, ...values, epoch, hwm: epoch }, SEAL_PURPOSE.packSettings, { root });
  writeTextInside(root, ["memory"], PACK_SETTINGS_FILE, `${JSON.stringify(next, null, 2)}\n`, { maxBytes: 16 * 1024 });
  return values;
}

/** Set one switch (setPackSettings with one pair). → the new value. */
export const setPackSetting = (key, value, opts = {}) => setPackSettings([[key, value]], opts)[key];
