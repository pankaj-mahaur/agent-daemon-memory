// The packs' command line (packs-2 plan 3.6, decision D8): `agent-daemon-memory packs status|off|config`.
//   project-setup, project-apply: the block in a project's instruction file (project-setup.mjs)
// (bin/packs.mjs, the plugin's server/packs.mjs and the launcher's `packs` verb all run this.)
//
//   status [--json]        every switch: its value, its default and the command that turns it off; whether the data verifies
//                          ("integrity failed, key changed"); whether the session-start lines can show here; the Codex limits
//   off                    the master switch (packs.enabled=off): user-only, sealed, and it asks for the dialog code
//   config [k=v …]         set a switch; a loosening (a value looser than its default) asks for the same code, tightening is free;
//                          with no argument, the current values
//
// The sealed write is settings-write.mjs (the only module that seals; this CLI is one of its two user-only callers). Reading goes
// through settings.mjs. Nothing here runs from a hook.

import os from "node:os";
import { adRoot } from "../ad-root.mjs";
import { PRODUCT, command as productCommand } from "../product.mjs";
import { PACK_SETTING_DEFS, PACK_SETTING_KEYS, loosensPackSetting, packSettingsFileNote, packSettingsView, validValue } from "./settings.mjs";
import { CODEX_LIMITS, LINE_CONDITIONS, packGroupSurface } from "./group-state.mjs";
import { storeIntegrity, uninstallLeftovers } from "./stores.mjs";
import { mapStatus, mapStatusLines } from "./map/status.mjs";

export const PACKS_USAGE = [
  "usage: packs <command>",
  "  status [--json]          every switch with its default and how to turn it off, whether the data verifies, whether the session-start lines can show",
  "  off                      turn every pack off (your own terminal; asks for the code from a dialog)",
  "  config [<key>=<value>…]  set a switch; loosening one asks for the same code, tightening is free; no argument shows the values",
  "  plan [list]              this project's plans: hash, whether you approved it, progress (read-only; you approve by typing the line in your coding agent)",
  "  plan review              the review rounds of this project's newest plan: findings and outcome (read-only)",
  "  handoff <command>        the handoff of this folder: list, show, save, pin, unpin, rm, config (packs handoff help)",
  "  map <command>            the project map: lint, check, index, init, accept, adopt (run `packs map` for the list)",
  "  skills stats [--days N] [<skill>]  how this project's skills are used (local usage log; read-only)",
  "  skills seed <skill> [--replace]    build the skill's trigger eval set (synthetic; kept outside the repo)",
  "  skills eval [<skill>]              score the eval set against the skill's description (read-only)",
  "  project-setup [options]  the short block for this project's CLAUDE.md or AGENTS.md: the file, its state and the text (read-only)",
  "  project-apply [options] --expect <hash>  write that block; project-setup prints the whole line",
].join("\n");

/** The command that turns one switch off, as a user types it in their own terminal. */
export const optOutCommand = (key) => (key === "packs.enabled" ? "packs off" : `packs config ${key}=${PACK_SETTING_DEFS[key].values.includes("off") ? "off" : PACK_SETTING_DEFS[key].values.at(-1)}`);

/** Everything `status` reports, as data. */
export async function packsStatus({ env = process.env, home = os.homedir(), cwd = process.cwd(), pluginEnabled, claudeVersion } = {}) {
  const root = adRoot({ env });
  const switches = packSettingsView({ env }).map((s) => ({ ...s, optOut: optOutCommand(s.key) }));
  let integrity;
  try {
    integrity = storeIntegrity(root);
  } catch (e) {
    integrity = { ok: false, status: "unreadable", message: `the data could not be read (${e?.message ?? e})`, total: 0, failed: 0, keyPresent: false };
  }
  let leftovers = [];
  try {
    leftovers = uninstallLeftovers(root);
  } catch {
    leftovers = [];
  }
  // The skill log's Read filter needs a Claude Code that honours the hook `if` (evolve/readfilter.mjs): the version comes from its package, no process.
  let readFilter;
  try {
    const v = claudeVersion !== undefined ? claudeVersion : await (await import("../hooks/hook-doctor.mjs")).claudeCodeVersion();
    readFilter = (await import("./evolve/readfilter.mjs")).readFilterVerdict(v);
  } catch {
    readFilter = { state: "unknown", version: null, note: "Claude Code's version could not be read" };
  }
  let handoffDropped = { count: 0, last: null };
  try {
    handoffDropped = (await import("./handoff/draft.mjs")).droppedDrafts(root);
  } catch {
    // no counter: nothing to say
  }
  const surface = await packGroupSurface({ env, home, cwd, ...(pluginEnabled !== undefined ? { pluginEnabled } : {}) });
  let map = null;
  try {
    map = mapStatus({ cwd, env, root });
  } catch {
    map = null;
  }
  return {
    enabled: switches.find((s) => s.key === "packs.enabled")?.value !== "off",
    switches,
    settingsNote: packSettingsFileNote({ env }),
    integrity,
    leftovers,
    surface,
    handoffDropped,
    map,
    skillLog: { mode: switches.find((x) => x.key === "evolve.log")?.value ?? "on", readFilter },
    codexLimits: CODEX_LIMITS,
  };
}

const SETTINGS_NOTES = {
  unsigned: "the settings file is not sealed: its loosening values are ignored (they read as the defaults)",
  "bad-seal": "the settings file does not verify (copied from another install, or altered): its loosening values are ignored (they read as the defaults)",
};

const integrityLine = (i) => {
  if (i.status === "ok") return `ok (${i.total} record${i.total === 1 ? "" : "s"} verify)`;
  if (i.status === "empty") return "nothing recorded yet";
  if (i.status === "integrity-failed") return `${i.message}: none of the ${i.total} record${i.total === 1 ? "" : "s"} verifies with this install's key, so none is shown or used (new records verify)`;
  return i.message;
};

const pad = (s, n) => String(s).padEnd(n);

/** The switch table: one row per switch, then what each one is. */
export function renderSwitches(s) {
  const w = Math.max(...s.switches.map((x) => x.key.length)) + 2;
  const lines = [`${pad("switch", w)}${pad("value", 12)}${pad("default", 10)}turn it off (your own terminal)`];
  for (const x of s.switches) lines.push(`${pad(x.key, w)}${pad(x.value + (x.source === "default" ? "" : ` (${x.source})`), 12)}${pad(x.default, 10)}${x.optOut}`);
  lines.push("", ...s.switches.map((x) => `  ${x.key}: ${x.what}`));
  return lines;
}

/** The human form of packsStatus. */
export function renderStatus(s) {
  const lines = [`${PRODUCT.displayName} packs: ${s.enabled ? "on" : "OFF (packs.enabled=off: no pack runs)"}`, "", ...renderSwitches(s)];
  lines.push("", `Data: ${integrityLine(s.integrity)}`);
  if (s.settingsNote) lines.push(`Settings: ${SETTINGS_NOTES[s.settingsNote] ?? s.settingsNote}`);
  if (s.handoffDropped?.count) lines.push("", `Handoff: ${s.handoffDropped.count} draft${s.handoffDropped.count === 1 ? " was" : "s were"} not stored because a secret survived the scrubber (nothing was kept; the next draft is tried again).`);
  if (s.map) {
    const m = s.map;
    lines.push("", "Project map:");
    lines.push(...mapStatusLines(m).map((l) => `  ${l}`));
  }
  lines.push("", "Session-start lines:", `  Claude Code: ${s.surface.claude.note}`, `  Codex: ${s.surface.codex.note}`, `  ${LINE_CONDITIONS}`);
  if (s.skillLog) lines.push("", "Skill usage log:", `  ${s.skillLog.mode === "off" ? "off: nothing is recorded" : `${s.skillLog.mode}: hashes and skill names only (stored in your ad root, never in a repository)`}`, `  SKILL.md reads: ${s.skillLog.readFilter.note}`);
  lines.push("", "Codex limits:", ...s.codexLimits.map((l) => `  ${l}`));
  lines.push("", `Run these in your own terminal, e.g. \`${productCommand("packs off")}\`. A loosening asks for a code from a dialog; the agent's own shell cannot.`);
  return lines.join("\n");
}

const argsOf = (argv) => {
  const o = { json: false, rest: [] };
  for (const a of argv) {
    if (a === "--json") o.json = true;
    else o.rest.push(a);
  }
  return o;
};

/** The user-only gate: the refusals and the dialog code. → { ok: true, proof } | { ok: false, text } */
async function confirm({ env, gate, err }) {
  const { userOnlyConfirm } = await import("../security/user-only.mjs");
  return userOnlyConfirm({ env, isTTY: gate.isTTY, ancestry: gate.ancestry, dialog: gate.dialog, ...(gate.ask ? { ask: gate.ask } : {}), out: err });
}

/**
 * @param {string[]} argv
 * @param {{ out?: Function, err?: Function, env?: object, gate?: object, home?: string, cwd?: string }} [o]
 *   gate: test stand-ins for the terminal, the process-chain probe, the dialog and the typed code (they count only under node's test runner)
 * @returns {Promise<number>} exit code: 0 done, 1 not done, 2 usage or refused
 */
export async function packsMain(argv = process.argv.slice(2), { out = (l) => console.log(l), err = (l) => console.error(l), env = process.env, gate = {}, home = os.homedir(), cwd = process.cwd() } = {}) {
  if (!argv.length || ["help", "--help", "-h"].includes(argv[0])) {
    out(PACKS_USAGE);
    return argv.length ? 0 : 2;
  }
  const [cmd, ...rest] = argv;
  if (cmd === "status") {
    const a = argsOf(rest);
    if (a.rest.length) {
      err(`packs status takes only --json\n${PACKS_USAGE}`);
      return 2;
    }
    const s = await packsStatus({ env, home, cwd });
    s.planGateIgnored = await planIgnored({ env, cwd });
    out(a.json ? JSON.stringify(s, null, 2) : renderStatus(s));
    // (PL3) the plan nudge was ignored in 3 sessions in a row here: offer to turn the gate off (loosening asks for the dialog code)
    const offer = a.json ? "" : (await import("./plan/gate.mjs")).ignoredOffer(s.planGateIgnored);
    if (offer) out(offer);
    return 0;
  }
  if (cmd === "off") {
    if (rest.length) {
      err(`packs off takes no argument\n${PACKS_USAGE}`);
      return 2;
    }
    return setSwitches([["packs.enabled", "off"]], { env, gate, out, err });
  }
  if (cmd === "config") {
    if (!rest.length) {
      out(renderSwitches(await packsStatus({ env, home, cwd })).join("\n"));
      return 0;
    }
    const sets = [];
    for (const a of rest) {
      const eq = a.indexOf("=");
      if (eq < 1) {
        err(`packs config: ${JSON.stringify(a.slice(0, 40))} is not key=value\n${PACKS_USAGE}`);
        return 2;
      }
      const key = a.slice(0, eq);
      const value = a.slice(eq + 1);
      if (!Object.hasOwn(PACK_SETTING_DEFS, key)) {
        err(`packs config: unknown switch ${JSON.stringify(key.slice(0, 40))} (${PACK_SETTING_KEYS.join(", ")})`);
        return 2;
      }
      if (validValue(key, value) === null) {
        err(`packs config: ${key} takes ${PACK_SETTING_DEFS[key].values.join(", ")}`);
        return 2;
      }
      sets.push([key, validValue(key, value)]);
    }
    return setSwitches(sets, { env, gate, out, err });
  }
  if (cmd === "plan") {
    if (rest.length === 1 && rest[0] === "review") return planReview({ env, cwd, out });
    if (rest.length && !(rest.length === 1 && rest[0] === "list")) {
      err(`packs plan takes list or review\n${PACKS_USAGE}`);
      return 2;
    }
    return planList({ env, cwd, out });
  }
  if (cmd === "handoff") return (await import("./handoff/cli.mjs")).handoffMain(rest, { out, err, env, cwd, gate, packsMain });
  if (cmd === "map") return (await import("./cli/map.mjs")).mapMain(rest, { out, err, env, gate, cwd });
  if (cmd === "skills") return (await import("./evolve/cli.mjs")).skillsMain(rest, { out, err, env, cwd });
  if (cmd === "project-setup" || cmd === "project-apply") return (await import("./project-setup.mjs")).projectSetupMain(cmd, rest, { out, err, env, cwd, home });
  err(`packs: unknown command ${JSON.stringify(String(cmd).slice(0, 40))}\n${PACKS_USAGE}`);
  return 2;
}

/** The plan gate's ignored-nudge count for this folder's project (0 when there is none or it cannot be read). */
async function planIgnored({ env, cwd }) {
  try {
    const [{ packProjectKey }, { ignoredCount }] = await Promise.all([import("./project-key.mjs"), import("./plan/gate.mjs")]);
    const project = packProjectKey(cwd, { env });
    return project ? ignoredCount(adRoot({ env }), project) : 0;
  } catch {
    return 0;
  }
}

/** `packs plan review`: the newest plan's review rounds, read-only. The findings are the reviewers' text: each line is cleaned and capped. */
async function planReview({ env, cwd, out }) {
  const [{ packProjectKey }, { listPlans }, { cleanLine, hashOf }, { MAX_ROUNDS, outcomeOf, reviewLine, reviewState, verifiedRounds }] = await Promise.all([
    import("./project-key.mjs"),
    import("./plan/store.mjs"),
    import("./plan/model.mjs"),
    import("./plan/review.mjs"),
  ]);
  const root = adRoot({ env });
  const project = packProjectKey(cwd, { env });
  const rec = project ? listPlans(root, project)[0] : null;
  if (!rec) {
    out("No plans recorded for this project.");
    return 0;
  }
  const rs = reviewState(rec, { root, project });
  out(`Plan ${rec.id}: "${cleanLine(rec.title).slice(0, 80)}"`);
  if (!rs.count) {
    out(`No review round yet (at most ${MAX_ROUNDS}). On Claude Code the agent reviews a plan with the plan-review skill.`);
    return 0;
  }
  out(reviewLine(rs));
  const ok = new Set(verifiedRounds(rec, { root, project }));
  const hash = hashOf(rec);
  for (const r of rec.rounds ?? []) {
    if (!ok.has(r)) {
      out(`Round ${Number(r?.n) || "?"}: does not verify (not counted).`);
      continue;
    }
    out(`Round ${r.n} (${new Date(r.at).toISOString().slice(0, 16).replace("T", " ")}${r.planHash === hash ? "" : ", an earlier version of the plan"}): ${outcomeOf(r)}`);
    for (const f of r.findings ?? []) out(`  - ${f.lens} ${f.sev}${f.resolved ? " (resolved)" : ""}: ${cleanLine(f.text).slice(0, 240)}`);
  }
  return 0;
}

/** `packs plan`: the project's plans, newest first (at most 10), read-only. A plan is the agent's text: each line is cleaned (render.mjs planSummary). */
async function planList({ env, cwd, out }) {
  const [{ packProjectKey }, { listPlans }, { approvalState }, { lintPlan }, { planSummary }] = await Promise.all([
    import("./project-key.mjs"),
    import("./plan/store.mjs"),
    import("./plan/approval.mjs"),
    import("./plan/lint.mjs"),
    import("./plan/render.mjs"),
  ]);
  const root = adRoot({ env });
  const project = packProjectKey(cwd, { env });
  const plans = project ? listPlans(root, project).slice(0, 10) : [];
  if (!plans.length) {
    out("No plans recorded for this project. A plan is written by your coding agent before a big change (the plan-change skill).");
    return 0;
  }
  for (const rec of plans) out(planSummary(rec, approvalState(rec, { root, project }), lintPlan(rec, { cwd })).join("\n"));
  return 0;
}

async function setSwitches(sets, { env, gate, out, err }) {
  const { setPackSettings } = await import("./settings-write.mjs");
  try {
    // A loosening is the user's decision: the refusals (agent shell, no terminal, an agent above) and the dialog code come first.
    let proof;
    if (sets.some(([k, v]) => loosensPackSetting(k, v))) {
      const c = await confirm({ env, gate, err });
      if (!c.ok) {
        err(`packs: nothing changed: ${c.text}`);
        return 2;
      }
      proof = c.proof;
    }
    // One sealed write for the whole call: all of the pairs apply, or none.
    setPackSettings(sets, { env, interactive: gate.isTTY ? true : Boolean(process.stdin.isTTY && process.stdout.isTTY), ancestry: gate.ancestry, proof });
  } catch (e) {
    err(`packs: ${e.message}`);
    return 2;
  }
  const now = packSettingsView({ env });
  for (const [k] of sets) {
    const x = now.find((v) => v.key === k);
    out(`${k}=${x.value}${x.value === sets.find(([key]) => key === k)[1] ? "" : ` (the ${x.source} says ${x.value}: that is tighter, so it stays)`}`);
  }
  if (sets.some(([k, v]) => k === "packs.enabled" && v === "off")) out("Every pack is off. Turn them back on with: packs config packs.enabled=on");
  if (sets.some(([k]) => k === "catalog.serve")) out("The server reads this when it starts: reconnect it or start a new session.");
  return 0;
}
