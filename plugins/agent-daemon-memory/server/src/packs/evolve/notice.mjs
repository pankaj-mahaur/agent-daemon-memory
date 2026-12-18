// The one-time notice (decision D3): "skill usage log on: hashes and skill names only". It is the session-start group's `notice` slot
// (packs/session-group.mjs): shown the first time a start renders the group after the log has recorded something (a `skill-log-active`
// marker, written with the first line), then never again. A user whose sessions never fire a skill sees nothing, since nothing was
// recorded. A `wx` marker under <ad root>/state/packs says the notice was shown; `commit` writes it only once the line really went out.

import fs from "node:fs";
import path from "node:path";
import { adRoot } from "../../ad-root.mjs";
import { walkInside } from "../store.mjs";
import { logMode } from "./log.mjs";

export const NOTICE_MARKER = "skill-log-notice";
export const ACTIVE_MARKER = "skill-log-active";
export const NOTICE_TEXT = "skill usage log on: hashes and skill names only (packs status; off: packs config evolve.log=off)";

const markerPath = (root) => path.join(root, "state", "packs", NOTICE_MARKER);

/** Cheap and synchronous: is there a notice to show (log on, something recorded, notice not shown yet)? A throw reads as no. */
export function noticeAvailable(env = process.env) {
  try {
    if (logMode({ env }) === "off") return false;
    const root = adRoot({ env });
    return fs.existsSync(path.join(root, "state", "packs", ACTIVE_MARKER)) && !fs.existsSync(markerPath(root));
  } catch {
    return false;
  }
}

/** The session line row: { slot: "notice", has, run }. `has` is the cheap check: no notice to show means the line costs a start nothing. */
export const noticeLine = Object.freeze({
  slot: "notice",
  has: () => noticeAvailable(),
  run: async (ctx) => {
    const env = ctx?.env ?? process.env;
    if (!noticeAvailable(env)) return null;
    return {
      full: NOTICE_TEXT,
      commit: () => {
        try {
          const root = adRoot({ env });
          walkInside(root, ["state", "packs"], { create: true });
          fs.writeFileSync(markerPath(root), `${new Date().toISOString()}\n`, { flag: "wx", mode: 0o600 });
        } catch {
          // already shown, or not writable: at worst it shows again
        }
      },
    };
  },
});
