// `protect on|off|status`: the user's switch for the delete block (hooks/delete-block.mjs), the one check that stops a call
// which would delete, move away or empty ~/.claude or the memory folder.
//   status, on   from any shell;
//   off          one plain command in the user's own terminal (security/user-only.mjs): no dialog, no code, no question.
// `rules pause` and `safety off` don't touch it. The state is one file (hooks/delete-block-switch.mjs).

import fs from "node:fs";
import path from "node:path";
import { PRODUCT, command as pinned } from "../product.mjs";
import { readSwitch, switchPath } from "../hooks/delete-block-switch.mjs";
import { ownTerminalWhy, userOnlyRefusal } from "../security/user-only.mjs";

export const protectUsage = ({ command = (v) => `ad ${v}` } = {}) => `usage: ${command("protect")} [status | on | off]`;

/** Switch the block off. → the record */
export function writeOff({ root, now = new Date() }) {
  const file = switchPath(root);
  const rec = { v: 1, off: true, since: now.toISOString() };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.rmSync(tmp, { force: true });
  fs.writeFileSync(tmp, `${JSON.stringify(rec)}\n`, { mode: 0o600, flag: "wx" });
  fs.renameSync(tmp, file);
  return rec;
}

/**
 * → exit code.
 * @param {string[]} argv  [on|off|status] [--yes]
 * @param {{out?:Function, env?:object, isTTY?:Function, ancestry?:Function, root?:string, command?:(v:string)=>string, now?:Date}} [o]
 */
export async function protectMain(argv = [], o = {}) {
  const out = o.out ?? ((l) => console.log(l));
  const env = o.env ?? process.env;
  const command = o.command ?? ((v) => pinned(v));
  const name = PRODUCT.displayName;
  const [sub = "status", ...rest] = argv.filter((a) => a !== "--yes" && a !== "-y");
  if (!["on", "off", "status"].includes(sub) || rest.length) {
    out(protectUsage({ command }));
    return 1;
  }
  const root = o.root ?? (await import("../ad-root.mjs")).adRoot({ env });
  const covers = "calls that would delete, move away or empty ~/.claude or the memory folder";
  if (sub === "status") {
    const s = readSwitch({ root });
    out(s.off ? `${name} delete block: off${s.since ? ` since ${s.since.slice(0, 16).replace("T", " ")} UTC` : ""}. Turn it on: \`${command("protect on")}\`` : `${name} delete block: on (it stops ${covers}).`);
    return 0;
  }
  if (sub === "off") {
    const refused = userOnlyRefusal({ env, isTTY: o.isTTY, ancestry: o.ancestry });
    if (refused) {
      out(`${name}: ${ownTerminalWhy(refused)}`);
      return 1;
    }
  }
  try {
    if (sub === "off") writeOff({ root, now: o.now });
    else fs.rmSync(switchPath(root), { force: true });
  } catch (e) {
    out(`${name}: nothing changed (${e?.message ?? e}).`);
    return 1;
  }
  out(sub === "off" ? `${name} delete block: off. ${covers[0].toUpperCase()}${covers.slice(1)} run now. Turn it on again: \`${command("protect on")}\`` : `${name} delete block: on.`);
  return 0;
}
