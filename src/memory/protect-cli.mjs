// `protect off|on|status` (owner request, 9 Dec 2026): the user's switch for ad's
// self-protection (hooks/self-protect.mjs), the check that stops an agent from running ad's
// review-only commands or writing ad's own files.
//   status  no token: on / off, with since and until;
//   on      no token: raising protection is always allowed, from any shell;
//   off     [--for 30m|1h|1d | --until-resume] (default 1 hour): the review token (the user's
//           own terminal) and the typed code, the proof `rules pause` takes. Refused from the
//           agent's shell (AD_TOOL_SHELL=1), with no terminal and from piped input.
// `rules pause` and `safety off` don't touch it, and it doesn't touch them. The state is one
// file in ad's protected memory/ folder (hooks/self-protect-switch.mjs reads it; a missing or
// malformed file means on). Nothing a hook or the MCP server runs reaches this file's writers.

import fs from "node:fs";
import path from "node:path";
import { PRODUCT, command as pinned } from "../product.mjs";
import { ownTerminalWhy } from "./dialog-code.mjs";
import { parseFor } from "./rules-cli.mjs";
import { epochPath, readEpoch, readSwitch, spanText, switchPath } from "../hooks/self-protect-switch.mjs";
import { SEAL_PURPOSE, sealRecord } from "../security/user-seal.mjs";

async function askLine(q) {
  const readline = await import("node:readline/promises");
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await rl.question(q);
  } finally {
    rl.close();
  }
}

/** From the agent's shell? (the same signals as safety's and the review token's refusal). */
const agentShell = (env, isTTY) => env.AD_TOOL_SHELL === "1" || !isTTY();

export const protectUsage = ({ fromAgent = false, command = (v) => `ad ${v}` } = {}) =>
  fromAgent
    ? `usage: ${command("protect status")} · ${command("protect on")}`
    : [`usage: ${command("protect status")}`, `       ${command("protect on")}`, `       ${command("protect off")} [--for 30m|1h|1d | --until-resume]`].join("\n");

/** Switch self-protection off (writes the sealed file). until: a Date, or null for until `protect on`. */
export function writeOff({ root, until = null, now = new Date() } = {}) {
  const file = switchPath(root);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // Sealed with the install's secret: readSwitch takes no other record as off (security/user-seal.mjs).
  // The epoch (self-protect-switch.mjs readEpoch) is part of the seal: `protect on` raises it, which retires every older record.
  let epoch = readEpoch(root);
  if (epoch === null) {
    // An epoch file this install didn't seal: replaced by one it did.
    bumpEpoch(root);
    epoch = readEpoch(root);
  }
  const rec = sealRecord({ v: 1, off: true, since: now.toISOString(), until: until ? until.toISOString() : null, epoch }, SEAL_PURPOSE.protectOff, { root });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.rmSync(tmp, { force: true });
  fs.writeFileSync(tmp, `${JSON.stringify(rec, null, 2)}\n`, { mode: 0o600, flag: "wx" });
  try {
    fs.renameSync(tmp, file);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
  return rec;
}

/** Raise the switch's epoch (a sealed counter file): every sealed "off" record made before this stops counting. */
function bumpEpoch(root) {
  const file = epochPath(root);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const next = (readEpoch(root) ?? Date.now()) + 1;
  const tmp = `${file}.${process.pid}.tmp`;
  fs.rmSync(tmp, { force: true });
  fs.writeFileSync(tmp, `${JSON.stringify(sealRecord({ v: 1, epoch: next }, SEAL_PURPOSE.protectEpoch, { root }))}\n`, { mode: 0o600, flag: "wx" });
  try {
    fs.renameSync(tmp, file);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
}

/** Switch self-protection on: bump the epoch (retiring every older record) and remove the file. → true when there was one. */
export function clearOff({ root } = {}) {
  const file = switchPath(root);
  let had = true;
  try {
    fs.lstatSync(file);
  } catch {
    had = false;
  }
  bumpEpoch(root);
  if (had) fs.rmSync(file, { force: true });
  return had;
}

/** → { until: Date|null } | { error } */
function parseOffArgs(args, now) {
  let forText;
  let untilResume = false;
  for (let i = 0; i < args.length; i++) {
    const a = String(args[i]);
    if (a === "--until-resume") untilResume = true;
    else if (a === "--for") {
      if (i + 1 >= args.length) return { error: "--for needs a value" };
      forText = String(args[++i]);
    } else if (/^--for=/.test(a)) forText = a.slice(6);
    else return { error: `unknown option ${a}` };
  }
  if (untilResume && forText !== undefined) return { error: null };
  if (untilResume) return { until: null };
  const ms = forText !== undefined ? parseFor(forText) : 3_600_000;
  if (ms === null) return { error: "--for takes minutes, hours or days (30m, 1h, 1d; up to 30 days)" };
  return { until: new Date(now.getTime() + ms) };
}

/**
 * → exit code.
 * @param {string[]} argv  [on|off|status] …
 * @param {{out?:Function, env?:object, isTTY?:Function, root?:string, ask?:Function, token?:Function,
 *   tty?:object, code?:()=>string, command?:(v:string)=>string, now?:Date}} [o]
 *   token, tty, code: seams for tests; the CLI route passes none.
 */
export async function protectMain(argv = [], o = {}) {
  const out = o.out ?? ((l) => console.log(l));
  const env = o.env ?? process.env;
  const isTTY = o.isTTY ?? (() => Boolean(process.stdin.isTTY && process.stdout.isTTY));
  const command = o.command ?? ((v) => pinned(v));
  const name = PRODUCT.displayName;
  const now = o.now ?? new Date();
  const sub = argv[0] ?? "status";
  const fromAgent = agentShell(env, isTTY);
  const rest = argv.slice(1);
  if (!["on", "off", "status"].includes(sub) || (sub !== "off" && rest.length)) {
    out(protectUsage({ fromAgent, command }));
    return 1;
  }
  const { adRoot } = await import("../ad-root.mjs");
  const root = o.root ?? adRoot({ env });

  if (sub === "status") {
    const s = readSwitch({ root, now: now.getTime() });
    if (s.off) {
      out(`${name} self-protection: off ${spanText(s)}. The rules and the starter safety policy are separate and unchanged.`);
      if (!fromAgent) out(`  Turn it on: \`${command("protect on")}\``);
    } else {
      const note = s.why === "expired" ? " (an earlier pause ran out)" : s.why === "unsigned" || s.why === "bad-seal" || s.why === "stale" ? " (a switch file is there, but this install didn't sign it: it counts as on; `protect on` removes it)" : "";
      out(`${name} self-protection: on${note}.`);
      if (!fromAgent) out(`  Turn it off for a while: \`${command("protect off")} [--for 30m|1h|1d | --until-resume]\` (your own terminal).`);
    }
    return 0;
  }

  if (sub === "on") {
    let had;
    try {
      had = clearOff({ root });
    } catch (e) {
      out(`${name}: couldn't turn self-protection on (${e?.message ?? e}).`);
      return 1;
    }
    out(`${name} self-protection: on${had ? "" : " (it already was)"}.`);
    return 0;
  }

  // off
  const parsed = parseOffArgs(rest, now);
  if (parsed.error !== undefined) {
    if (parsed.error) out(`${name}: ${parsed.error}`);
    out(protectUsage({ fromAgent, command }));
    return 1;
  }
  if (fromAgent) {
    // S4: no command here; the decision is the user's, in their own terminal.
    out(`${name}: self-protection is turned off by the user, in their own terminal. Nothing changed.`);
    return 1;
  }
  const svc = await import("./review-service.mjs");
  const t = await (o.token ?? (() => svc.reviewToken({ ask: o.ask ?? askLine, out })))();
  if (!t?.token || !svc.isReviewToken(t.token)) {
    out(`${name}: nothing changed: ${ownTerminalWhy(t?.refused)}`);
    return 1;
  }
  const { confirmTypedCode } = await import("./typed-code.mjs");
  const span = parsed.until ? `until ${parsed.until.toISOString().slice(0, 16).replace("T", " ")} UTC` : "until you turn it on again";
  const c = await confirmTypedCode({ what: `Turn off self-protection ${span} (the agent can then run ad's review commands and write its files)`, proven: t.dialogProven === true, tty: o.tty, code: o.code?.() });
  if (!c.ok) {
    out(`${name}: nothing changed (${c.text.replace(/; nothing changed$/, "")}).`);
    return 1;
  }
  try {
    const rec = writeOff({ root, until: parsed.until, now });
    out(`${name} self-protection: off ${spanText(rec)}. The rules and the starter safety policy still run (pause them separately). Turn it on again: \`${command("protect on")}\``);
    return 0;
  } catch (e) {
    out(`${name}: nothing changed (${e?.message ?? e}).`);
    return 1;
  }
}
