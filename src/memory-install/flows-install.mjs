// The flow plugin's place in memory's installer (plugin-skills-workflows M6, 12 §M6).
//
//   install [--flows | --no-flows]   offers `flow` after memory's own steps: a one-line opt-in in a
//                                    terminal, default no; a script says --flows. Already installed
//                                    by us (or a Codex rendering present): kept current, no question.
//   uninstall [--purge-data]         removes only what flows' own ledger records, by the same rules as
//                                    memory's items: a user-edited or foreign file is kept and reported.
//
// Claude Code: the plugin comes through Claude Code's own `claude plugin` commands (marketplace add,
// install, update, uninstall), the same plugin route memory has; with no `claude` on the PATH (or
// AD_SKIP_CLAUDE_CLI=1) the /plugin lines are printed instead, as setup does for memory. Whether the plugin
// loaded is read from `claude plugin list --json` errors[], never from an exit code: an install that
// lacks its dependency exits 0 and the plugin still fails to load (12 v16.3).
// Codex: skill folders and TOML agents, written by flows' own setup (src/flows/codex-host.mjs: marker +
// sha, ours only), which this calls.
//
// Records: flows' own ledger (<ad root>/flows/ledger.json, ledger v2) holds one item per thing we added:
// kind "plugin" ({id}) and "marketplace" ({name}) on claude-code, "skill-dir" and "agent-file" on codex.
// An item that existed before the install is recorded preExisted and never removed.

import fs from "node:fs";
import path from "node:path";
import { parse as parseJsonc } from "jsonc-parser";
import { PRODUCT, FLOWS_PLUGIN } from "../product.mjs";
import { yesToPurge } from "../security/user-only.mjs";
import { EXEC_FORM_MIN_VERSION } from "../hooks/routes.mjs";
import { claudeConfigDir } from "../env/host-dirs.mjs";
import { cmpVersion, launcherFile } from "../memory/launch/dists.mjs";
import { PRESETS } from "../flows/paste-block.mjs";
import { runClaude } from "./claude-cli.mjs";
import { codexHome } from "./setup-codex.mjs";
import { dropItem, itemId, openLedger2ForWrite, upsertItem, writeLedger2 } from "./ledger2.mjs";
import { readLedger } from "./ledger.mjs";
import { claudePluginEnabled } from "./hosts.mjs";

export const FLOW_ID = `${FLOWS_PLUGIN}@${PRODUCT.marketplace}`;
export const MEMORY_ID = `${PRODUCT.plugin}@${PRODUCT.marketplace}`;
export const flowsLedgerFile = (root) => path.join(root, "flows", "ledger.json");
/** The flows run data `uninstall --purge-data` deletes (under <ad root>/flows/). Settings, overlays and the ledger stay. */
export const RUN_DATA = Object.freeze(["runs", "sessions", "inplace"]);
/** The user's own terminal answered yes? (default no) */
const yes = (a) => /^\s*y(es)?\s*$/i.test(String(a ?? ""));

const readJsonc = (f) => {
  try {
    const errors = [];
    const j = parseJsonc(fs.readFileSync(f, "utf8").replace(/^\u{FEFF}/u, ""), errors, { allowTrailingComma: true });
    return errors.length ? null : j;
  } catch {
    return null;
  }
};

/* ------------------------------------------------------------------ */
/* Claude Code's plugin state, from its own files                      */
/* ------------------------------------------------------------------ */

/**
 * What Claude Code has recorded (installed_plugins.json, settings enabledPlugins, known_marketplaces.json).
 * → { dir, marketplaces, flowIds, entry(id, {scope}), from(marketplace) }
 */
export function claudeState({ env = {}, home }) {
  const dir = claudeConfigDir({ env, home });
  const records = readJsonc(path.join(dir, "plugins", "installed_plugins.json"))?.plugins ?? {};
  const enabled = readJsonc(path.join(dir, "settings.json"))?.enabledPlugins ?? {};
  const marketplaces = Object.keys(readJsonc(path.join(dir, "plugins", "known_marketplaces.json")) ?? {});
  // scope "user": only the user-scope record counts (what flow's install writes); a project-scope install is the user's.
  const entry = (id, { scope } = {}) => {
    if (!records[id]) return null;
    const list = [records[id]].flat();
    const rec = scope ? list.find((r) => r?.scope === scope) : list.find((r) => r?.scope === "user") ?? list[0];
    if (!rec) return null;
    return { id, installPath: rec?.installPath ?? null, version: rec?.version ?? null, enabled: enabled[id] !== false };
  };
  return {
    dir,
    marketplaces,
    flowIds: Object.keys(records).filter((k) => k.startsWith(`${FLOWS_PLUGIN}@`)),
    entry,
    /** The installed plugin ids that come from one marketplace. */
    from: (market) => Object.keys(records).filter((k) => k.endsWith(`@${market}`)),
  };
}

/** `claude plugin list --json` → [{ id, version, enabled, errors: string[] }] | null (not JSON, or a shape we don't know). */
export function parsePluginList(text) {
  const s = String(text ?? "");
  let j;
  try {
    j = JSON.parse(s);
  } catch {
    const a = s.search(/[[{]/);
    const b = Math.max(s.lastIndexOf("]"), s.lastIndexOf("}"));
    try {
      j = JSON.parse(s.slice(a, b + 1));
    } catch {
      return null;
    }
  }
  const arr = Array.isArray(j) ? j : [j?.plugins, j?.installed].find(Array.isArray);
  if (!arr) return null;
  const text1 = (e) => (typeof e === "string" ? e : e?.message ?? e?.error ?? JSON.stringify(e));
  return arr
    .filter((p) => p && typeof p === "object")
    .map((p) => ({
      id: p.id ?? p.plugin ?? p.name ?? null,
      version: p.version ?? null,
      enabled: p.enabled !== false,
      errors: (Array.isArray(p.errors) ? p.errors : []).map(text1),
    }));
}

/** The claude CLI to use, or null: none on the PATH, or AD_SKIP_CLAUDE_CLI=1 (tests, locked-down machines). */
export const claudeCli = (ctx) => (ctx.env?.AD_SKIP_CLAUDE_CLI === "1" ? null : ctx.resolve("claude"));

const LIST_TIMEOUT_MS = 30_000;
const cliOpts = (ctx) => ({ env: ctx.env, timeoutMs: ctx.cliTimeoutMs ?? 240_000 });
const plugin = (ctx, resolved, args) => runClaude(resolved, ["plugin", ...args], cliOpts(ctx));

/**
 * What Claude Code says about one plugin, from `claude plugin list --json` → { checked, present, errors, version }
 * (checked false, with `why`: the list couldn't be read: timed out, not JSON, or no plugin ids in it).
 * `present` false with `checked` true: the list has no such plugin, whatever the exit code said.
 */
export async function loadErrors(ctx, resolved, id = FLOW_ID) {
  const r = await runClaude(resolved, ["plugin", "list", "--json"], { env: ctx.env, timeoutMs: ctx.listTimeoutMs ?? LIST_TIMEOUT_MS });
  if (r.timedOut) return { checked: false, errors: [], why: `claude plugin list timed out after ${(ctx.listTimeoutMs ?? LIST_TIMEOUT_MS) / 1000} s` };
  const list = parsePluginList(r.out);
  if (!list) return { checked: false, errors: [], why: r.code !== 0 ? `claude plugin list exited ${r.code}` : "its output isn't the JSON list" };
  if (list.length && !list.some((p) => p.id)) return { checked: false, errors: [], why: "the list names no plugin ids" };
  const mine = list.find((p) => p.id === id);
  return { checked: true, present: Boolean(mine), errors: mine?.errors ?? [], version: mine?.version ?? null };
}

/* ------------------------------------------------------------------ */
/* The "only ours" guard                                               */
/* ------------------------------------------------------------------ */

/**
 * What uninstall does with one Claude Code item of flows' ledger, given what is live now (null: gone).
 * → { action: "remove" } | { action: "keep", why } | { action: "gone" }
 *   plugin       live { id }: ours only when recorded as flow@<our marketplace>, and not there before us.
 *   marketplace  live { name }: ours only when we added it, and no plugin of it is left (memory uses it too).
 */
export function flowsPluginDecision(item, live, { othersFrom = [] } = {}) {
  if (live === undefined || live === null) return { action: "gone" };
  if (item.preExisted) return { action: "keep", why: "you had it before" };
  if (item.kind === "plugin") {
    if (item.locator?.id !== FLOW_ID || live.id !== FLOW_ID) return { action: "keep", why: `it isn't ${FLOW_ID}` };
    return { action: "remove" };
  }
  if (item.kind === "marketplace") {
    if (item.locator?.name !== PRODUCT.marketplace || live.name !== PRODUCT.marketplace) return { action: "keep", why: `it isn't the ${PRODUCT.marketplace} marketplace` };
    // retain: kept only for now, so the record stays and a later uninstall takes the marketplace once nothing uses it.
    if (othersFrom.length) return { action: "keep", retain: true, why: `${othersFrom.join(", ")} still use${othersFrom.length === 1 ? "s" : ""} it` };
    return { action: "remove" };
  }
  return { action: "keep", why: "not a Claude Code plugin item" };
}

/* ------------------------------------------------------------------ */
/* Which hosts, and what the user does next                            */
/* ------------------------------------------------------------------ */

const exists = (p) => {
  try {
    fs.statSync(p);
    return true;
  } catch {
    return false;
  }
};

/** The hosts flow can go to here, narrowed by --host → { claude, codex } */
export function flowsHostsPresent(ctx, hosts = null) {
  const wants = (id) => !hosts?.length || hosts.includes(id);
  return {
    claude: wants("claude-code") && Boolean(ctx.resolve("claude") || exists(claudeConfigDir({ env: ctx.env, home: ctx.home }))),
    codex: wants("codex") && Boolean(ctx.resolve("codex") || exists(codexHome(ctx))),
  };
}

const flowsItems = (root) => {
  try {
    const j = JSON.parse(fs.readFileSync(flowsLedgerFile(root), "utf8"));
    return j?.schemaVersion === 2 && Array.isArray(j.items) ? j.items : [];
  } catch {
    return [];
  }
};

/**
 * Where flow is already ours, so install keeps it current without asking: a plugin flow's ledger records
 * as added by us (one you had before, or installed yourself, is yours and never updated here), and Codex
 * files flows wrote. `there`: a flow plugin is installed on Claude Code whoever put it there.
 */
export function flowsPresent(ctx, present) {
  const items = flowsItems(ctx.root);
  const st = claudeState(ctx);
  // "Ours" needs the record AND a live install: a plugin you removed in /plugin (or Codex files you deleted)
  // leaves a stale record, and a stale record is not consent to put it back.
  return {
    claude: present.claude && items.some((i) => i.host === "claude-code" && i.kind === "plugin" && !i.preExisted) && Boolean(st.entry(FLOW_ID, { scope: "user" })),
    codex: present.codex && items.some((i) => i.host === "codex" && (i.kind === "skill-dir" || i.kind === "agent-file") && i.file && exists(i.file)),
    there: present.claude && st.flowIds.length > 0,
  };
}

/** The plugin record of a flow plugin that is no longer installed: dropped (the marketplace record stays until it is really gone). */
export async function dropStalePlugin(ctx, now = new Date()) {
  const items = flowsItems(ctx.root).filter((i) => i.host === "claude-code" && i.kind === "plugin" && !i.preExisted);
  if (!items.length || claudeState(ctx).entry(FLOW_ID, { scope: "user" })) return;
  await forgetItems(ctx, items.map((i) => i.id), now);
}

const DESCRIBE = Object.freeze({
  next: "which preset fits your task",
  build: "plan, build and review a change in its own workspace",
  fix: "reproduce a bug, find the cause, fix and prove it",
  critique: "a second opinion on your diff, a branch or a PR",
  iterate: "build in rounds until the checks pass",
  parallel: "build independent parts in parallel workspaces",
  project: "research, plan in parts, then build part by part",
});
export const START_CAP = 8;

/**
 * doctor's and install's "start here" list: at most 8 commands. The front door (`next`), then the
 * presets that exist (most used first), then doctor.
 * @param {{claude?: boolean, command: (verb: string) => string, presets?: string[]}} o  claude false: the Codex spelling ($flow-build)
 * @returns {{ command: string, what: string }[]}
 */
export function startHere({ claude = true, command, presets = PRESETS }) {
  const spell = (n) => (claude ? `/${FLOWS_PLUGIN}:${n}` : `$${FLOWS_PLUGIN}-${n}`);
  const order = Object.keys(DESCRIBE).filter((n) => n === "next" || presets.includes(n));
  const rest = presets.filter((p) => !order.includes(p));
  const doctor = { command: command("doctor"), what: "is everything wired" };
  return [...[...order, ...rest].map((n) => ({ command: spell(n), what: DESCRIBE[n] ?? n })).slice(0, START_CAP - 1), doctor];
}

/** The lines install prints after a flow install and doctor prints under "Start here". */
export const startHereLines = (o) => startHere(o).map((s) => `  ${s.command}  ${s.what}`);

/* ------------------------------------------------------------------ */
/* Install                                                             */
/* ------------------------------------------------------------------ */

const flowsCtx = (ctx, sources) => ({ home: ctx.home, env: ctx.env, root: ctx.root, version: ctx.version ?? null, display: ctx.display, ...(sources ? { sources } : {}) });

async function locked(ctx, fn) {
  const { withFlowsLedgerLock } = await import("../flows/allow-write.mjs");
  return withFlowsLedgerLock(ctx.root, fn, { lockWaitMs: ctx.lockWaitMs });
}

async function recordItems(ctx, items, now) {
  return locked(ctx, async () => {
    const file = flowsLedgerFile(ctx.root);
    const opened = openLedger2ForWrite(ctx.root, { now, file });
    if (opened.refuse) return opened.refuse;
    for (const it of items) upsertItem(opened.ledger, { host: "claude-code", file: null, version: ctx.version ?? null, now, ...it });
    await writeLedger2(ctx.root, opened.ledger, { file });
    return null;
  });
}

async function forgetItems(ctx, ids, now) {
  return locked(ctx, async () => {
    const file = flowsLedgerFile(ctx.root);
    const opened = openLedger2ForWrite(ctx.root, { now, file });
    if (opened.refuse) return;
    for (const id of ids) dropItem(opened.ledger, id);
    if (opened.ledger.items.length) await writeLedger2(ctx.root, opened.ledger, { file });
    else fs.rmSync(file, { force: true });
  });
}

/** The /plugin lines a user runs in Claude Code (what setup prints for memory). */
export function pluginLines(known) {
  return [
    "  In Claude Code:",
    ...(known ? [] : [`    /plugin marketplace add ${PRODUCT.marketplaceRepo}`]),
    `    /plugin install ${FLOW_ID}`,
  ];
}

/** Why flow can't go on Claude Code when memory uses its MCP entry, and the way out. */
export function routeText(ctx) {
  return [
    "· Claude Code: flow's plugin needs memory as a plugin, and memory here uses its MCP entry (one route per host). Nothing was added for flow.",
    `  The way out: in Claude Code run /plugin marketplace add ${PRODUCT.marketplaceRepo} and /plugin install ${MEMORY_ID} (memory's plugin route), then ${ctx.command("install --host claude-code --flows")}.`,
    `  If memory's MCP entry is already installed, take it out first: ${ctx.command("uninstall --host claude-code")}.`,
  ].join("\n");
}

/**
 * An explicit --flows that Claude Code can't honour: memory's Claude Code route is (or this run makes it) the
 * MCP entry. Checked before memory's own step, so nothing is changed and no remedy loops. → text | null
 */
export function flowsRouteBlocked(ctx, opts = {}) {
  if (!opts.flows || opts.noFlows) return null;
  if (!flowsHostsPresent(ctx, opts.hosts).claude) return null;
  if (claudePluginEnabled(ctx.home, ctx.env)) return null;
  const usesMcp = Boolean(readLedger(ctx.root).hosts?.["claude-code"]);
  if (!usesMcp && !(opts.noPlugin || opts.noSetup || ctx.noSetup)) return null;
  return routeText(ctx);
}

async function installClaude(ctx, { dryRun, now }) {
  const { out } = ctx;
  const st = claudeState(ctx);
  const known = st.marketplaces.includes(PRODUCT.marketplace);
  const resolved = claudeCli(ctx);

  if (st.flowIds.length && !st.flowIds.includes(FLOW_ID)) {
    out(`· Claude Code: ${st.flowIds[0]} is installed already; no second flow plugin added`);
    return { code: 0, state: "other" };
  }

  // One route per host: the flow plugin depends on the memory plugin, so memory running without its plugin (--no-plugin) rules it out.
  if (!claudePluginEnabled(ctx.home, ctx.env) && readLedger(ctx.root).hosts?.["claude-code"]) {
    out(routeText(ctx));
    return { code: 2, state: "route" };
  }

  if (resolved) {
    const v = await Promise.resolve(ctx.claudeVersion?.()).catch(() => null);
    if (v && cmpVersion(v, EXEC_FORM_MIN_VERSION) < 0) {
      out(`· Claude Code ${v}: the flow plugin's hooks need ${EXEC_FORM_MIN_VERSION} or later; update Claude Code, then run install --flows again`);
      return { code: 2, state: "old" };
    }
  }

  // Already ours: keep it current.
  const have = st.entry(FLOW_ID);
  if (have) {
    const stale = ctx.version && have.version && cmpVersion(have.version, ctx.version) < 0;
    if (!stale) {
      out(`✓ Claude Code: ${FLOW_ID}${have.version ? ` ${have.version}` : ""} is installed${have.enabled ? "" : " (turned off in Claude Code)"}`);
      // A plugin that was there before ad's install is the user's: recorded so uninstall keeps it.
      if (!dryRun && !flowsItems(ctx.root).some((i) => i.kind === "plugin" && i.locator?.id === FLOW_ID)) {
        await recordItems(ctx, [{ kind: "plugin", locator: { id: FLOW_ID }, value: { id: FLOW_ID, version: have.version }, preExisted: true }], now);
      }
      return { code: 0, state: "same" };
    }
    if (dryRun) {
      out(`  would update ${FLOW_ID} ${have.version} → ${ctx.version}`);
      return { code: 0, state: "dry" };
    }
    if (!resolved) {
      out(`· Claude Code: ${FLOW_ID} ${have.version} is older than ${ctx.version}. Update it in Claude Code: /plugin update ${FLOW_ID}`);
      return { code: 0, state: "manual" };
    }
    const u = await plugin(ctx, resolved, ["update", FLOW_ID, "--scope", "user"]);
    if (u.timedOut) out(`✗ Claude Code: updating ${FLOW_ID} timed out after ${(cliOpts(ctx).timeoutMs) / 1000} s`);
    const after = claudeState(ctx).entry(FLOW_ID);
    const err = await loadErrors(ctx, resolved);
    if (err.errors.length) return failedToLoad(ctx, err);
    if (err.checked && !err.present) {
      out(`✗ Claude Code: ${FLOW_ID} is not in claude plugin list --json after the update: ${ctx.command("doctor")}`);
      return { code: 2, state: "broken" };
    }
    if (!err.checked) {
      out(`· Claude Code: updated ${FLOW_ID}, but couldn't confirm that it loads (${err.why}): run ${ctx.command("doctor")}`);
      return { code: u.timedOut ? 2 : 0, state: "unconfirmed" };
    }
    out(`✓ Claude Code: ${FLOW_ID} ${after?.version ?? ctx.version}${after?.version && after.version !== have.version ? ` (was ${have.version})` : ""}`);
    return { code: 0, state: "updated" };
  }

  if (dryRun) {
    out(resolved ? `  would run: claude plugin ${known ? "" : `marketplace add ${PRODUCT.marketplaceRepo}; claude plugin `}install ${FLOW_ID} --scope user` : `  would print the /plugin lines for ${FLOW_ID}`);
    return { code: 0, state: "dry" };
  }
  if (!resolved) {
    out(`· Claude Code: ${FLOW_ID} isn't installed. ${resolved === null && ctx.env?.AD_SKIP_CLAUDE_CLI === "1" ? "(AD_SKIP_CLAUDE_CLI=1: Claude Code's CLI isn't run.)" : "(no `claude` on the PATH.)"}`);
    for (const l of pluginLines(known)) out(l);
    return { code: 0, state: "manual" };
  }

  // The ledger first: if the install then fails the items read as gone, never as the user's.
  const items = [];
  if (!known) items.push({ kind: "marketplace", locator: { name: PRODUCT.marketplace }, value: { name: PRODUCT.marketplace, source: PRODUCT.marketplaceRepo } });
  items.push({ kind: "plugin", locator: { id: FLOW_ID }, value: { id: FLOW_ID, version: ctx.version ?? null } });
  const refused = await recordItems(ctx, items, now);
  if (refused) {
    out(`✗ ${refused}`);
    return { code: 2, state: "failed" };
  }
  const idOf = (kind, locator) => itemId({ host: "claude-code", kind, file: null, locator });
  const pluginItem = idOf("plugin", { id: FLOW_ID });
  const marketItem = idOf("marketplace", { name: PRODUCT.marketplace });
  const fail = async (what, r, dropIds) => {
    await forgetItems(ctx, dropIds, now);
    const why = r.timedOut ? `timed out after ${cliOpts(ctx).timeoutMs / 1000} s` : r.out.trim().split("\n").pop() || `exit ${r.code}`;
    out(`✗ Claude Code: ${what} ${r.timedOut ? "timed out" : "failed"} (${why}). Nothing recorded for it. Do it yourself:`);
    for (const l of pluginLines(false)) out(l);
    return { code: 2, state: "failed" };
  };
  if (!known) {
    const r = await plugin(ctx, resolved, ["marketplace", "add", PRODUCT.marketplaceRepo]);
    if ((r.code !== 0 || r.timedOut) && !claudeState(ctx).marketplaces.includes(PRODUCT.marketplace)) return fail("adding the marketplace", r, [marketItem, pluginItem]);
    out(`✓ Claude Code: marketplace ${PRODUCT.marketplace} added (${PRODUCT.marketplaceRepo})`);
  }
  // From here the marketplace is really there: a failed plugin install drops the plugin record only.
  const r = await plugin(ctx, resolved, ["install", FLOW_ID, "--scope", "user"]);
  if ((r.code !== 0 || r.timedOut) && !claudeState(ctx).entry(FLOW_ID)) return fail(`installing ${FLOW_ID}`, r, [pluginItem]);
  // The exit code says nothing about loading, or even about installing: read the list (errors[], and is it there).
  const err = await loadErrors(ctx, resolved);
  const there = claudeState(ctx).entry(FLOW_ID);
  if ((err.checked && !err.present) || (!err.checked && !there)) return fail(`installing ${FLOW_ID}`, { code: 0, out: "claude plugin list --json doesn't show it" }, [pluginItem]);
  const dep = /\(\+ (\d+) dependenc/.exec(r.out);
  if (err.errors.length) {
    out(`✓ Claude Code: ${FLOW_ID} installed${dep ? ` (and its dependency, the ${PRODUCT.plugin} plugin)` : ""}`);
    return failedToLoad(ctx, err);
  }
  if (!err.checked) {
    out(`· Claude Code: ${FLOW_ID} was installed, but couldn't confirm that it loads (${err.why}): run ${ctx.command("doctor")}`);
    return { code: r.timedOut ? 2 : 0, state: "unconfirmed" };
  }
  out(`✓ Claude Code: ${FLOW_ID} installed${dep ? ` (and its dependency, the ${PRODUCT.plugin} plugin)` : ""}`);
  if (dep) out(`  The memory plugin came with it, so memory's own /plugin lines are done. Then run ${ctx.command("setup")} in your own terminal.`);
  return { code: 0, state: "installed" };
}

function failedToLoad(ctx, err) {
  ctx.out(`✗ Claude Code: ${FLOW_ID} is installed but Claude Code can't load it:`);
  for (const e of err.errors) ctx.out(`    ${e}`);
  ctx.out(`  Fix what it names (memory ${">=3.4.0-0 <4"} is its dependency), then run ${ctx.command("doctor")}.`);
  return { code: 2, state: "broken" };
}

async function installCodex(ctx, { dryRun, now, sources }) {
  const { out } = ctx;
  const home = codexHome(ctx);
  if (!fs.existsSync(launcherFile(ctx.root))) {
    out(`· Codex: the flow skills run through memory's launcher, which isn't installed here yet: ${ctx.command("install --host codex")} first`);
    return { code: 2, state: "no-launcher" };
  }
  if (dryRun) {
    out(`  would write the flow skill folders and agent files into ${ctx.display(home)}`);
    return { code: 0, state: "dry" };
  }
  const { setupCodex } = await import("../flows/codex-host.mjs");
  const r = await setupCodex(flowsCtx(ctx, sources), { now });
  for (const l of r.lines) out(`${r.code === 0 ? "✓" : "✗"} Codex: ${l}`);
  return { code: r.code, state: r.code === 0 ? "installed" : "failed" };
}

/**
 * Install flow on the hosts present. → { code: 0 ok | 2 partly, states: { claude?, codex? } }
 * @param {object} ctx  install's context
 * @param {{hosts?: string[], dryRun?: boolean, now?: Date, sources?: object}} [o]
 */
export async function flowsInstall(ctx, { hosts = null, dryRun = false, now = new Date(), sources } = {}) {
  const present = flowsHostsPresent(ctx, hosts);
  const states = {};
  let code = 0;
  if (!present.claude && !present.codex) {
    ctx.out("· flow: no Claude Code or Codex found here; nothing added");
    return { code, states };
  }
  if (present.claude) {
    const r = await installClaude(ctx, { dryRun, now });
    states.claude = r.state;
    code = Math.max(code, r.code);
  }
  if (present.codex) {
    const r = await installCodex(ctx, { dryRun, now, sources });
    states.codex = r.state;
    code = Math.max(code, r.code);
  }
  const live = Object.values(states).some((s) => ["installed", "updated", "same"].includes(s));
  if (live && !dryRun) {
    ctx.out("Start here:");
    for (const l of startHereLines({ claude: Boolean(states.claude && ["installed", "updated", "same"].includes(states.claude)), command: ctx.command })) ctx.out(l);
  }
  return { code, states };
}

/**
 * install's flow step, after memory's own: keeps an installed flow current, adds one on --flows or a
 * "y" in a terminal, and otherwise says in one line how. → exit code (0, or 2 when a step failed)
 */
export async function flowsStep(ctx, opts = {}) {
  if (opts.noFlows) return 0;
  const present = flowsHostsPresent(ctx, opts.hosts);
  if (!present.claude && !present.codex) return 0;
  if (present.claude && !opts.dryRun) await dropStalePlugin(ctx, opts.now);
  const have = flowsPresent(ctx, present);
  // Without --flows only the hosts where flow is already ours are kept current.
  let hosts = opts.hosts;
  let go = Boolean(opts.flows);
  if (!go && (have.claude || have.codex)) {
    go = true;
    hosts = [have.claude && "claude-code", have.codex && "codex"].filter(Boolean);
  }
  if (!go) {
    // A flow plugin you installed yourself needs no offer, and an update offers nothing.
    if (have.there || ctx.updating) return 0;
    const hint = `flow adds the /flow:build, /flow:fix and /flow:critique presets (optional): ${ctx.command("install --flows")}`;
    if (opts.dryRun || opts.yes || !ctx.isTTY?.()) {
      ctx.out(`· ${hint}`);
      return 0;
    }
    go = yes(await ctx.ask("Also add the flow plugin (presets like /flow:build, /flow:fix)? [y/N] "));
    if (!go) {
      ctx.out(`· Skipped flow. Later: ${ctx.command("install --flows")}`);
      return 0;
    }
  }
  const r = await flowsInstall(ctx, { hosts, dryRun: opts.dryRun, now: opts.now, sources: opts.sources });
  return r.code;
}

/* ------------------------------------------------------------------ */
/* Uninstall                                                           */
/* ------------------------------------------------------------------ */

async function uninstallClaude(ctx, { now }) {
  const { out } = ctx;
  const items = flowsItems(ctx.root).filter((i) => i.host === "claude-code" && (i.kind === "plugin" || i.kind === "marketplace"));
  const resolved = claudeCli(ctx);
  const drop = [];
  let code = 0;
  const run = async (item, args, check) => {
    if (!resolved) {
      out(`· Claude Code: ${AD_SKIP(ctx) ? "AD_SKIP_CLAUDE_CLI=1" : "no `claude` on the PATH"}: ${item.kind === "plugin" ? `/plugin uninstall ${item.locator.id}` : `/plugin marketplace remove ${item.locator.name}`} in Claude Code to finish`);
      code = 2;
      return false;
    }
    await plugin(ctx, resolved, args);
    if (check()) return true;
    out(`✗ Claude Code: ${item.locator?.id ?? item.locator?.name} is still there after claude plugin ${args[0]}; run uninstall again`);
    code = 2;
    return false;
  };
  for (const item of items.filter((i) => i.kind === "plugin")) {
    const st = claudeState(ctx);
    const id = item.locator?.id;
    // The user-scope record is the one flow's install wrote: a project-scope install of it is the user's own.
    const e = typeof id === "string" ? st.entry(id, { scope: "user" }) : null;
    const d = flowsPluginDecision(item, e ? { id } : undefined);
    if (d.action === "gone") drop.push(item.id);
    else if (d.action === "keep") {
      out(`· Claude Code: ${id} kept: ${d.why}`);
      drop.push(item.id);
    } else if (await run(item, ["uninstall", id, "--scope", "user"], () => !claudeState(ctx).entry(id, { scope: "user" }))) {
      out(`✓ Claude Code: ${id} removed`);
      drop.push(item.id);
    }
  }
  for (const item of items.filter((i) => i.kind === "marketplace")) {
    const st = claudeState(ctx);
    const name = item.locator?.name;
    const d = flowsPluginDecision(item, st.marketplaces.includes(name) ? { name } : undefined, { othersFrom: st.from(name) });
    if (d.action === "gone") drop.push(item.id);
    else if (d.action === "keep") {
      out(`· Claude Code: marketplace ${name} kept: ${d.why}`);
      if (!d.retain) drop.push(item.id);
    } else if (await run(item, ["marketplace", "remove", name], () => !claudeState(ctx).marketplaces.includes(name))) {
      out(`✓ Claude Code: marketplace ${name} removed`);
      drop.push(item.id);
    }
  }
  if (drop.length) await forgetItems(ctx, drop, now);
  return code;
}

const AD_SKIP = (ctx) => ctx.env?.AD_SKIP_CLAUDE_CLI === "1";

/** flows' run data under <ad root>/flows/ → what is there. */
export function runDataPresent(root) {
  return RUN_DATA.filter((n) => exists(path.join(root, "flows", n)));
}

async function purgeRunData(ctx, { force, yes = false, adShared, narrowed }) {
  const { out } = ctx;
  const there = runDataPresent(ctx.root);
  if (!there.length) return 0;
  // The same rule as memory's own purge: while ad itself uses this folder, it takes --force.
  if (adShared && !force) {
    out("Flows run data kept: ad itself uses the same folder. Uninstall ad first, or add --force.");
    return 1;
  }
  const dir = path.join(ctx.root, "flows");
  if (!(await yesToPurge({ question: `This deletes flows' run data (${there.join(", ")}) in ${ctx.display(dir)}: runs, kept in-place undo records, live-run pointers${narrowed ? " (--purge-data is not narrowed by --host: it covers every host)" : ""}. Delete it?`, yes, ask: ctx.ask, env: ctx.env }))) {
    out("Not confirmed: flows run data kept.");
    return 1;
  }
  for (const n of there) fs.rmSync(path.join(dir, n), { recursive: true, force: true });
  try {
    fs.rmdirSync(dir); // only when nothing else is left
  } catch {}
  out(`Flows run data deleted. Undo points in your repos (refs/flows) and workspaces under .claude/worktrees/flows-* stay: ${ctx.command("flows status")} lists them with the clean-up commands.`);
  return 0;
}

/**
 * Take back what flow's install added and flows wrote: the Claude Code plugin items, the Codex skill
 * folders and agent files (a changed or foreign one is kept and reported), the allow rules, the skills
 * index and the enforcement matcher. --purge-data adds the run data. → exit code
 */
export async function flowsUninstall(ctx, { hosts = null, purgeData = false, force = false, adShared = false, now = new Date() } = {}) {
  const wants = (id) => !hosts?.length || hosts.includes(id);
  const items = flowsItems(ctx.root);
  let code = 0;
  // Nothing under <ad root>/flows/: flows was never used here, and there is nothing to take back.
  if (!exists(path.join(ctx.root, "flows"))) return 0;
  if (wants("codex") && items.some((i) => i.host === "codex")) {
    const { uninstallCodex } = await import("../flows/codex-host.mjs");
    const r = await uninstallCodex(flowsCtx(ctx), { now });
    for (const l of r.lines) ctx.out(`· Codex: ${l}`);
    code = Math.max(code, r.code);
  }
  if (wants("claude-code")) {
    code = Math.max(code, await uninstallClaude(ctx, { now }));
    const { uninstallClaudeSide } = await import("../flows/codex-host.mjs");
    const r = await uninstallClaudeSide({ root: ctx.root, home: ctx.home, env: ctx.env, now });
    for (const l of r.lines) ctx.out(`· ${l}`);
    code = Math.max(code, r.code);
  }
  if (purgeData) code = Math.max(code, await purgeRunData(ctx, { force, yes, adShared, narrowed: Boolean(hosts?.length) }));
  return code;
}
