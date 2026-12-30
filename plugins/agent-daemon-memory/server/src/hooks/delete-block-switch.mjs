// The user's switch for the delete block (delete-block.mjs): `protect off` writes it, `protect on` removes it
// (memory/protect-cli.mjs). One small file in the memory folder, { "v": 1, "off": true, "since": ISO }. A missing or
// unreadable file means on. (An older version's sealed self-protect-off.json is not read any more.)

import fs from "node:fs";
import path from "node:path";

export const SWITCH_FILE = "delete-block.json";
export const switchPath = (root) => path.join(root, "memory", SWITCH_FILE);

/** → { off: boolean, since: string|null } */
export function readSwitch({ root }) {
  try {
    const rec = JSON.parse(fs.readFileSync(switchPath(root), "utf8"));
    return rec?.off === true ? { off: true, since: typeof rec.since === "string" ? rec.since.slice(0, 40) : null } : { off: false, since: null };
  } catch {
    return { off: false, since: null };
  }
}
