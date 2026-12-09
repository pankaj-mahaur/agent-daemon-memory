// The user-only half of the packs' switches: writes <adRoot>/packs/settings.json sealed with the user's signer
// (security/user-seal.mjs, purpose pack-settings). Only user-only commands import this (`packs config` and `packs off`, P0.3): the MCP
// server, the record store and every hook step read through settings.mjs and never seal. A test (packs-seal-callers) keeps it so.
//
// Loosening a switch (a value looser than its default: plan.gate warn|off, packs.enabled off, evolve.log snippets,
// evolve.research web) is the user's decision: refused from an agent's shell and without a terminal, and it takes the proof
// userOnlyConfirm issued after the dialog code. Tightening is free. Only values that already count (sealed ones, or the default and
// tighter) are carried into a new record, so a write never launders a forged value.

import { adRoot } from "../ad-root.mjs";
import { SEAL_PURPOSE, sealRecord } from "../security/user-seal.mjs";
import { isUserOnlyProof, userOnlyRefusal, USER_ONLY_TEXTS } from "../security/user-only.mjs";
import { writePrivate } from "../verify/state.mjs";
import { PACK_SETTING_DEFS, loosensPackSetting, packSettingsPath, readPackSettingsFile, validValue } from "./settings.mjs";

/**
 * Set one switch. → the new value. `proof`: what userOnlyConfirm issued after the dialog code; a loosening takes one.
 * `interactive`/`ancestry`: the terminal check and a test stand-in for the process-chain probe.
 */
export function setPackSetting(key, value, { env = process.env, interactive = false, ancestry, proof } = {}) {
  if (!Object.hasOwn(PACK_SETTING_DEFS, key)) throw new Error(`unknown pack setting ${key} (${Object.keys(PACK_SETTING_DEFS).join(", ")})`);
  const v = validValue(key, value);
  if (v === null) throw new Error(`${key} takes ${PACK_SETTING_DEFS[key].values.join(", ")}`);
  if (loosensPackSetting(key, v)) {
    const text = !interactive
      ? USER_ONLY_TEXTS.noTty
      : userOnlyRefusal({ env, isTTY: () => interactive, ancestry }) ?? (isUserOnlyProof(proof) ? null : "it needs the code from the dialog (run `packs config` in your own terminal)");
    if (text) throw new Error(`Loosening ${key} is the user's decision: run \`packs config ${key}=${v}\` in your own terminal. (${text})`);
  }
  const root = adRoot({ env });
  const next = sealRecord({ ...readPackSettingsFile(env), [key]: v }, SEAL_PURPOSE.packSettings, { root });
  writePrivate(packSettingsPath({ env }), JSON.stringify(next, null, 2) + "\n");
  return v;
}
