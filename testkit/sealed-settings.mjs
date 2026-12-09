// Test helper: write the verify settings file the way `verify config` does (sealed with the install's key), so a test
// can start from a user-set loosening. An unsigned file can only say the defaults or tighter (src/verify/settings.mjs).
import fs from "node:fs";
import path from "node:path";
import { SEAL_PURPOSE, sealRecord } from "../src/security/user-seal.mjs";

/** → the file's path. `root`: the ad root the settings are read from. */
export function writeSealedSettings(root, rec) {
  const file = path.join(root, "verify", "settings.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(sealRecord(rec, SEAL_PURPOSE.verifySettings, { root }), null, 2)}\n`, { mode: 0o600 });
  return file;
}
