// install.entries and install.adoptLegacy (API v2, V5).
//
//   entries      the hook and MCP entries of this package and of ad in a host's config, each
//                classified by routes.classifyHandler (the user's own hooks are not listed):
//                Claude Code  <CLAUDE_CONFIG_DIR|~/.claude>/settings.json, the memory plugin's
//                             hooks.json (installed_plugins.json), .claude.json's MCP entry
//                Codex        <CODEX_HOME|~/.codex>/hooks.json, config.toml (inline [hooks]
//                             arrays and the [mcp_servers] entry)
//   adoptLegacy  ad's older entries (`ad hook …`, `ad session-start`, `ad query-retrieve`,
//                `ad digest`, `node …/runtime/bin/hook.mjs <event>`) rewritten: their memory
//                steps to this package's launcher entries, ad's steps to `--ad-only` entries.
//                A backup of each file first, ledger v2 items for the launcher entries (with
//                what they took over), idempotent; the user's own hooks are never touched.
//                An `ad …` entry running only ad's steps stays as it is when ad's dispatcher
//                path isn't known (adHook, or one of ad's dispatcher entries in the same file).

import fs from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { applyEdits, modify } from "jsonc-parser";
import { AD_STEPS, ROUTES, classifyHandler, routesFor } from "../hooks/routes.mjs";
import { claudeConfigDir, codexHomeDir } from "../env/host-dirs.mjs";
import { launcherFile } from "../memory/launch/dists.mjs";
import { PRODUCT } from "../product.mjs";
import { backup, inspect, writeChecked } from "./fsx.mjs";
import { openLedger2ForWrite, upsertItem, writeLedger2 } from "./ledger2.mjs";
import { parseSettings } from "./setup.mjs";
import { safeToml, inlineHooks, codexCommand } from "./setup-codex.mjs";
import { tomlString } from "./edit-toml.mjs";

export const ADOPT_HOSTS = Object.freeze(["claude-code", "codex"]);
const AD_DISPATCHER_RE = /(?:^|[\\/])runtime[\\/]bin[\\/]hook\.mjs$/i;
const LAUNCHER_RE = /(?:^|[\\/])memory[\\/]launch[\\/]run\.mjs$/i;
const HOOK_TAIL_RE = /(?:^|[\\/])bin[\\/]hook\.mjs$/i;
const normMatcher = (m) => (m && m !== "*" ? m : null);

/**
 * A caller's adHook: an absolute path to an existing file ending in bin/hook.mjs, else an error.
 * (It is written into a command line the host runs; nothing else is taken.)
 */
export function checkAdHook(adHook) {
  if (adHook == null) return null;
  const p = String(adHook);
  if (typeof adHook !== "string" || !path.isAbsolute(p) || !HOOK_TAIL_RE.test(p) || /[\0\r\n]/.test(p)) throw new Error("install.adoptLegacy: adHook must be the absolute path of ad's bin/hook.mjs");
  let st;
  try {
    st = fs.statSync(p);
  } catch {
    st = null;
  }
  if (!st?.isFile()) throw new Error(`install.adoptLegacy: adHook ${p} isn't a file`);
  return p;
}

// ad's dispatcher path as one word of the command line Codex hands to its shell: single-quoted
// on POSIX (sh reads nothing inside), double-quoted on Windows only when it holds no character
// PowerShell or cmd would read there; null when it can't be written safely.
const WIN_QUOTABLE = /^[A-Za-z0-9_.:\/\\ ()-]+$/;
export function shellWord(p, platform = process.platform) {
  const s = String(p);
  if (/[\0\r\n]/.test(s)) return null;
  if (platform === "win32") return WIN_QUOTABLE.test(s) ? `"${s.replace(/\\/g, "/")}"` : null;
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

// Steps both halves run: this package's part through the launcher, ad's own part (its project
// context at session start) through an --ad-only entry, so adoption never drops ad's half.
export const SHARED_STEPS = Object.freeze(["session-start"]);

const routeHost = (host) => (host === "codex" ? "codex" : "claude");
const normHost = (host) => (host === "claude" ? "claude-code" : host);

/** An older entry of ad's that adoptLegacy rewrites. */
export function isLegacy(info) {
  if (!info) return false;
  if (info.kind === "legacy") return true;
  return info.kind === "dispatcher" && !info.launcher && !info.plugin && !info.adOnly && AD_DISPATCHER_RE.test(String(info.script ?? ""));
}

const readText = (file) => {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
};

function pluginHooksFiles(env, home) {
  const dir = claudeConfigDir({ env, home });
  let records;
  try {
    records = JSON.parse(fs.readFileSync(path.join(dir, "plugins", "installed_plugins.json"), "utf8"));
  } catch {
    return [];
  }
  const out = [];
  for (const [id, entry] of Object.entries(records?.plugins ?? {})) {
    if (!id.startsWith(`${PRODUCT.plugin}@`)) continue;
    for (const r of Array.isArray(entry) ? entry : [entry]) if (typeof r?.installPath === "string") out.push(path.join(r.installPath, "hooks", "hooks.json"));
  }
  return out;
}

/** The files of a host that can hold hooks: { file, source, format, writable }. */
export function hookFiles(ctx, host) {
  const { env, home } = ctx;
  if (normHost(host) === "codex") {
    const dir = codexHomeDir({ env, home });
    const config = path.join(dir, "config.toml");
    const parsed = safeToml(readText(config) ?? "");
    return [
      { file: path.join(dir, "hooks.json"), source: "codex-hooks", format: "json", writable: true },
      ...(parsed.ok && inlineHooks(parsed.doc) ? [{ file: config, source: "codex-config", format: "toml", writable: true }] : []),
    ];
  }
  return [
    { file: path.join(claudeConfigDir({ env, home }), "settings.json"), source: "claude-settings", format: "json", writable: true },
    ...pluginHooksFiles(env, home).map((file) => ({ file, source: "claude-plugin", format: "json", writable: false })),
  ];
}

function hooksOf(text, format) {
  if (text == null) return { ok: true, doc: null };
  if (format === "toml") {
    const p = safeToml(text);
    return p.ok ? { ok: true, doc: p.doc } : { ok: false, error: p.error };
  }
  const p = parseSettings(text);
  return p.ok ? { ok: true, doc: p.root } : { ok: false, error: p.error };
}

function mcpEntries(ctx, host) {
  const { env, home } = ctx;
  const out = [];
  const add = (file, name, entry) => {
    const words = [entry?.command, ...(Array.isArray(entry?.args) ? entry.args : [])].map(String);
    out.push({ host, file, name, entry, ours: name === PRODUCT.mcpServerKey || words.some((w) => LAUNCHER_RE.test(w)) });
  };
  if (normHost(host) === "codex") {
    const file = path.join(codexHomeDir({ env, home }), "config.toml");
    const p = safeToml(readText(file) ?? "");
    for (const [name, entry] of Object.entries(p.ok ? (p.doc.mcp_servers ?? {}) : {})) if (name === PRODUCT.mcpServerKey || LAUNCHER_RE.test(String(entry?.args ?? ""))) add(file, name, entry);
  } else {
    const file = path.isAbsolute(env.CLAUDE_CONFIG_DIR ?? "") ? path.join(claudeConfigDir({ env, home }), ".claude.json") : path.join(home, ".claude.json");
    const p = parseSettings(readText(file) ?? "");
    for (const [name, entry] of Object.entries(p.ok ? (p.root.mcpServers ?? {}) : {})) {
      const words = [entry?.command, ...(Array.isArray(entry?.args) ? entry.args : [])].map(String);
      if (name === PRODUCT.mcpServerKey || words.some((w) => LAUNCHER_RE.test(w))) add(file, name, entry);
    }
  }
  return out;
}

/**
 * The classified entries of one host. → { host, hooks: [{file, source, hostEvent, matcher, group,
 * index, handler, info, legacy}], mcp: [{file, name, entry, ours}], errors: [{file, error}] }
 */
export function entries(ctx, { host = "claude-code" } = {}) {
  host = normHost(host);
  if (!ADOPT_HOSTS.includes(host)) throw new Error(`install.entries: unknown host ${host}`);
  const hooks = [];
  const errors = [];
  for (const f of hookFiles(ctx, host)) {
    const parsed = hooksOf(readText(f.file), f.format);
    if (!parsed.ok) {
      errors.push({ file: f.file, error: parsed.error });
      continue;
    }
    for (const [hostEvent, groups] of Object.entries(parsed.doc?.hooks ?? {})) {
      if (!Array.isArray(groups)) continue;
      groups.forEach((g, gi) => {
        (Array.isArray(g?.hooks) ? g.hooks : []).forEach((h, hi) => {
          const info = classifyHandler(h, { hostEvent, matcher: g.matcher });
          if (info) hooks.push({ file: f.file, source: f.source, hostEvent, matcher: g.matcher ?? null, group: gi, index: hi, handler: h, info, legacy: isLegacy(info) });
        });
      });
    }
  }
  return { host, hooks, mcp: mcpEntries(ctx, host), errors };
}

// ad's dispatcher event for one of ad's steps (on this host event when one serves it there).
export function adEventOf(step, hostEvent) {
  const serves = (r) => r.steps.includes(step) || Boolean(r.stepMatchers?.[step]);
  if (step === "slash-command-use") return { event: "skill.use", timeout: 5 };
  const r = ROUTES.find((x) => serves(x) && x.hostEvent === hostEvent) ?? ROUTES.find(serves);
  return r ? { event: r.event, timeout: r.timeout } : null;
}

const withAdOnly = (h) => {
  const x = structuredClone(h);
  if (Array.isArray(x.args)) x.args = [...x.args, "--ad-only"];
  else x.command = `${x.command} --ad-only`;
  return x;
};

/**
 * The hooks map with ad's older entries rewritten. → { hooks, changes: [{hostEvent, matcher,
 * from, to: [{hostEvent, matcher, handler, kind}]}], kept: [handler], added: [...] }
 */
export function planAdopt(hooks, { host = "claude-code", launcher, adHook = null, node = "node", platform = process.platform } = {}) {
  host = normHost(host);
  const current = hooks && typeof hooks === "object" && !Array.isArray(hooks) ? hooks : {};
  const changes = [];
  const kept = [];
  const added = [];
  // ad's dispatcher: given, else the one ad's own entries in this file run.
  if (adHook != null && (typeof adHook !== "string" || !path.isAbsolute(adHook) || !HOOK_TAIL_RE.test(adHook))) throw new Error("install.adoptLegacy: adHook must be the absolute path of ad's bin/hook.mjs");
  const found = adHook ?? Object.entries(current).flatMap(([hostEvent, gs]) => (Array.isArray(gs) ? gs : []).flatMap((g) => (Array.isArray(g?.hooks) ? g.hooks : []).map((h) => classifyHandler(h, { hostEvent, matcher: g.matcher })))).find((i) => i?.kind === "dispatcher" && AD_DISPATCHER_RE.test(String(i.script ?? "")))?.script ?? null;
  // On Codex the path goes into a shell command line: written only when it can be quoted safely.
  const adWord = found == null ? null : host === "codex" ? shellWord(found, platform) : found;
  const adScript = adWord == null ? null : found;
  // What is already there (an entry is added once, however many older ones it replaces).
  const keyOf = (hostEvent, matcher, info) => `${hostEvent}\u{0}${matcher ?? ""}\u{0}${info.event}\u{0}${info.launcher ? "launcher" : info.adOnly ? "ad" : "other"}`;
  const have = new Set();
  for (const [hostEvent, gs] of Object.entries(current)) {
    for (const g of Array.isArray(gs) ? gs : []) {
      for (const h of Array.isArray(g?.hooks) ? g.hooks : []) {
        const info = classifyHandler(h, { hostEvent, matcher: g.matcher });
        if (info?.kind === "dispatcher") have.add(keyOf(hostEvent, g.matcher, info));
      }
    }
  }
  const launcherHandlerFor = (route, timeout) => {
    if (host === "codex") return { type: "command", command: codexCommand(launcher, route.event, platform, node), timeout };
    const h = { type: "command", command: node || "node", args: [launcher, "hook", route.event, "--host", "claude-code"], timeout };
    if (route.event === "tool.before") h.onFailure = "continue";
    return h;
  };
  const adHandlerFor = (event, timeout) => {
    if (host === "codex") return { type: "command", command: `node ${adWord} ${event} --host codex --ad-only`, timeout };
    return { type: "command", command: node || "node", args: [adScript, event, "--ad-only"], timeout };
  };
  const next = {};
  const sources = new Map();
  for (const [hostEvent, gs] of Object.entries(current)) {
    if (!Array.isArray(gs)) {
      next[hostEvent] = gs;
      continue;
    }
    const out = [];
    for (const g of gs) {
      if (!Array.isArray(g?.hooks)) {
        out.push(g);
        continue;
      }
      const hs = [];
      for (const h of g.hooks) {
        const info = classifyHandler(h, { hostEvent, matcher: g.matcher });
        if (!isLegacy(info)) {
          hs.push(h);
          continue;
        }
        const mem = info.steps.filter((s) => !AD_STEPS.includes(s));
        const ad = info.steps.filter((s) => AD_STEPS.includes(s));
        // ad's half of a shared step: from ad's own dispatcher when it has one, else ad's script.
        const shared = info.steps.filter((s) => SHARED_STEPS.includes(s));
        const dispatcherForm = info.kind === "dispatcher";
        const adPart = [...ad, ...shared];
        if (!info.steps.length || (adPart.length && !dispatcherForm && !adScript)) {
          // Nothing ad knows to rewrite it to: it stays as it is.
          hs.push(h);
          kept.push(h);
          continue;
        }
        const groupMatcher = g.matcher && g.matcher !== "*" ? g.matcher : null;
        const to = [];
        const timeoutOf = (t) => Math.max(Number.isFinite(h.timeout) ? h.timeout : 0, t);
        for (const route of routesFor(mem, routeHost(host)).filter((r) => r.steps.some((s) => mem.includes(s)))) {
          const spec = ROUTES.find((r) => r.event === route.event && r.hostEvent === route.hostEvent);
          const matcher = route.matcher ?? (!spec?.matcher && !spec?.stepMatchers ? groupMatcher : null);
          to.push({ hostEvent: route.hostEvent, matcher, handler: launcherHandlerFor(route, timeoutOf(route.timeout)), kind: "launcher", event: route.event });
        }
        if (adPart.length) {
          if (dispatcherForm) to.push({ hostEvent, matcher: g.matcher ?? null, handler: withAdOnly(h), kind: "ad-only", event: info.event });
          else {
            const events = new Map();
            for (const s of adPart) {
              const e = adEventOf(s, hostEvent);
              if (e) events.set(e.event, e.timeout);
            }
            for (const [event, t] of events) to.push({ hostEvent, matcher: g.matcher ?? null, handler: adHandlerFor(event, timeoutOf(t)), kind: "ad-only", event });
          }
        }
        changes.push({ hostEvent, matcher: g.matcher ?? null, from: h, to });
        // The first replacement that belongs in this group takes the older entry's place, so
        // the handlers after it (the user's, ad's guard) keep their positions — Codex trusts a
        // hook by its position.
        const here = to.find((t) => t.hostEvent === hostEvent && normMatcher(t.matcher) === normMatcher(g.matcher) && !have.has(keyOf(t.hostEvent, t.matcher, { event: t.event, launcher: t.kind === "launcher", adOnly: t.kind === "ad-only" })));
        if (here) {
          const k = keyOf(here.hostEvent, here.matcher, { event: here.event, launcher: here.kind === "launcher", adOnly: here.kind === "ad-only" });
          have.add(k);
          here.placed = true;
          hs.push(here.handler);
          const { placed: _p, ...entry } = here;
          added.push({ ...entry, key: k, adopted: [h] });
        }
      }
      if (!hs.length) continue;
      const same = hs.length === g.hooks.length && hs.every((x, i) => x === g.hooks[i]);
      const ng = same ? g : { ...g, hooks: hs };
      if (!same) sources.set(ng, g);
      out.push(ng);
    }
    next[hostEvent] = out;
  }
  for (const c of changes) {
    for (const t of c.to) {
      if (t.placed) continue;
      const k = keyOf(t.hostEvent, t.matcher, { event: t.event, launcher: t.kind === "launcher", adOnly: t.kind === "ad-only" });
      if (have.has(k)) {
        // Already there (or added for an earlier entry): the older one goes, nothing is added twice.
        const found = added.find((a) => a.key === k);
        if (found) found.adopted.push(c.from);
        continue;
      }
      have.add(k);
      const group = t.matcher ? { matcher: t.matcher, hooks: [t.handler] } : { hooks: [t.handler] };
      (next[t.hostEvent] ??= []).push(group);
      added.push({ ...t, key: k, adopted: [c.from] });
    }
  }
  for (const [hostEvent, gs] of Object.entries(next)) if (Array.isArray(gs) && !gs.length && current[hostEvent]?.length) delete next[hostEvent];
  // Every handler that stays but at another position (Codex asks to trust it again).
  const moved = [];
  if (changes.length) {
    const at = (doc) => {
      const m = new Map();
      for (const [ev, gs] of Object.entries(doc)) (Array.isArray(gs) ? gs : []).forEach((g, gi) => (Array.isArray(g?.hooks) ? g.hooks : []).forEach((h, hi) => m.set(h, { hostEvent: ev, group: gi, index: hi })));
      return m;
    };
    const was = at(current);
    const now = at(next);
    for (const [h, a] of was) {
      const b = now.get(h);
      if (b && (b.hostEvent !== a.hostEvent || b.group !== a.group || b.index !== a.index)) moved.push({ handler: h, from: a, to: b });
    }
  }
  return { hooks: changes.length ? next : current, changes, kept, added: added.map(({ key, placed, ...a }) => a), moved, sources };
}

/* ---------- writing ---------- */

const eolOf = (text) => (/\r\n/.test(text) ? "\r\n" : "\n");
const indentOf = (text) => {
  const m = String(text).match(/^[ \t]+(?=")/m);
  return m ? m[0] : "  ";
};

function jsonWithHooks(text, hooks) {
  const p = parseSettings(text ?? "");
  if (!p.ok) return { refuse: p.error };
  const ind = indentOf(p.body);
  const edits = modify(p.body, ["hooks"], hooks, { formattingOptions: { insertSpaces: !ind.includes("\t"), tabSize: ind.includes("\t") ? 1 : ind.length, eol: eolOf(p.body) } });
  const body = applyEdits(p.body, edits);
  const back = parseSettings(body);
  if (!back.ok || !isDeepStrictEqual(back.root, { ...p.root, hooks })) return { refuse: "the edited file didn't read back as planned" };
  return { text: p.bom + body };
}

const tomlValue = (v) => (typeof v === "string" ? tomlString(v) : typeof v === "number" || typeof v === "boolean" ? String(v) : Array.isArray(v) && v.every((x) => typeof x === "string") ? `[${v.map(tomlString).join(", ")}]` : null);
function tomlGroup(hostEvent, group, eol) {
  const lines = [`[[hooks.${hostEvent}]]`];
  for (const [k, v] of Object.entries(group)) {
    if (k === "hooks") continue;
    const tv = tomlValue(v);
    if (tv == null) return null;
    lines.push(`${/^[A-Za-z0-9_-]+$/.test(k) ? k : tomlString(k)} = ${tv}`);
  }
  for (const h of group.hooks ?? []) {
    lines.push(`[[hooks.${hostEvent}.hooks]]`);
    for (const [k, v] of Object.entries(h)) {
      const tv = tomlValue(v);
      if (tv == null) return null;
      lines.push(`${/^[A-Za-z0-9_-]+$/.test(k) ? k : tomlString(k)} = ${tv}`);
    }
  }
  return lines.join(eol) + eol;
}

/**
 * config.toml with the inline hook groups replaced: each changed group's block rewritten (or
 * removed when emptied), new groups appended; the rest of the text as it was. The result must
 * parse to exactly the planned document, else it is refused.
 */
function tomlWithHooks(text, before, hooks) {
  const eol = eolOf(text);
  const lines = String(text).split(/\r?\n/);
  const header = /^\s*\[\[\s*hooks\.([A-Za-z]+)\s*\]\]\s*(?:#.*)?$/;
  const blocks = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(header);
    if (!m) continue;
    const ev = m[1];
    const sub = new RegExp(`^\\s*\\[\\[\\s*hooks\\.${ev}\\.hooks\\s*\\]\\]`);
    let j = i + 1;
    while (j < lines.length && !(/^\s*\[/.test(lines[j]) && !sub.test(lines[j]))) j++;
    // Trailing blank and comment lines stay outside the block (a comment above the next
    // table belongs to it).
    let end = j;
    while (end > i + 1 && (!lines[end - 1].trim() || /^\s*#/.test(lines[end - 1]))) end--;
    blocks.push({ ev, start: i, end });
  }
  // Each event's groups, in order, as the old document has them.
  const seen = {};
  const out = [];
  let at = 0;
  const removedFor = {};
  for (const b of blocks) {
    const idx = (seen[b.ev] = (seen[b.ev] ?? -1) + 1);
    const old = before.hooks?.[b.ev]?.[idx];
    out.push(...lines.slice(at, b.start));
    at = b.end;
    const kept = (hooks[b.ev] ?? []).filter((g) => g.__src === old);
    if (!old) return { refuse: "its hook groups couldn't be matched to their text" };
    if (!kept.length) {
      removedFor[b.ev] = true;
      continue;
    }
    if (kept[0].__same) {
      out.push(...lines.slice(b.start, b.end));
      continue;
    }
    const t = tomlGroup(b.ev, strip(kept[0]), eol);
    if (t == null) return { refuse: "a hook group holds values ad can't write back" };
    out.push(...t.replace(/\r?\n$/, "").split(/\r?\n/));
  }
  out.push(...lines.slice(at));
  let result = out.join(eol);
  const appended = Object.entries(hooks).flatMap(([ev, gs]) => (Array.isArray(gs) ? gs : []).filter((g) => g.__new).map((g) => [ev, g]));
  for (const [ev, g] of appended) {
    const t = tomlGroup(ev, strip(g), eol);
    if (t == null) return { refuse: "a new hook group couldn't be written" };
    result = `${result.replace(/(\r?\n)*$/, "")}${eol}${eol}${t}`;
  }
  const want = { ...before, hooks: Object.fromEntries(Object.entries(hooks).map(([ev, gs]) => [ev, Array.isArray(gs) ? gs.map(strip) : gs]).filter(([, gs]) => !Array.isArray(gs) || gs.length || !removedFor)) };
  const back = safeToml(result);
  if (!back.ok || !isDeepStrictEqual(normToml(back.doc), normToml(want))) return { refuse: "the edited config.toml didn't read back as planned (edit it by hand)" };
  return { text: result };
}
const strip = (g) => {
  const { __src, __same, __new, ...rest } = g;
  return rest;
};
// An event left with no groups reads back as absent from TOML.
const normToml = (doc) => {
  const d = structuredClone(doc);
  for (const [k, v] of Object.entries(d.hooks ?? {})) if (Array.isArray(v) && !v.length) delete d.hooks[k];
  return d;
};

// The planned groups tagged with where they came from (TOML is rewritten block by block).
function tagGroups(before, plan, sources = null) {
  const tagged = {};
  const origin = new Map();
  for (const [ev, gs] of Object.entries(before ?? {})) for (const g of Array.isArray(gs) ? gs : []) origin.set(g, true);
  for (const [ev, gs] of Object.entries(plan)) {
    if (!Array.isArray(gs)) {
      tagged[ev] = gs;
      continue;
    }
    tagged[ev] = gs.map((g) => {
      if (origin.has(g)) return { ...g, __src: g, __same: true };
      if (sources?.has(g)) return { ...g, __src: sources.get(g) };
      const src = (before?.[ev] ?? []).find((o) => Array.isArray(o?.hooks) && Array.isArray(g.hooks) && g.hooks.length && g.hooks.every((h) => o.hooks.includes(h)) && o.matcher === g.matcher);
      return src ? { ...g, __src: src } : { ...g, __new: true };
    });
  }
  return tagged;
}

/**
 * Rewrite ad's older entries on `hosts`. → { dryRun, files: [{host, file, changes, added, kept,
 * backup, written, refused}] }. A second run changes nothing.
 */
export async function adoptLegacy(ctx, { hosts = ADOPT_HOSTS, dryRun = false, adHook = null, node = "node", platform = process.platform, now = new Date() } = {}) {
  adHook = checkAdHook(adHook);
  const launcher = launcherFile(ctx.root);
  // Entries that run a launcher that isn't there would break every hook: setup installs it first.
  const noLauncher = fs.existsSync(launcher) ? null : `the launcher isn't installed (${launcher}); run setup first`;
  const files = [];
  for (const host of hosts.map(normHost)) {
    if (!ADOPT_HOSTS.includes(host)) throw new Error(`install.adoptLegacy: unknown host ${host}`);
    for (const f of hookFiles(ctx, host).filter((x) => x.writable)) {
      const t = inspect(f.file);
      if (!t.exists) continue;
      const parsed = hooksOf(t.text, f.format);
      if (!parsed.ok) {
        files.push({ host, file: f.file, changes: [], added: [], kept: [], refused: parsed.error, written: false });
        continue;
      }
      const before = parsed.doc?.hooks;
      const plan = planAdopt(before, { host, launcher, adHook, node, platform });
      const row = { host, file: f.file, changes: plan.changes, added: plan.added, kept: plan.kept, retrust: host === "codex" ? plan.moved : [], backup: null, written: false, refused: plan.changes.length ? noLauncher : null };
      // A dry run shows the hooks map the file would hold.
      if (dryRun) row.hooks = plan.hooks ?? null;
      files.push(row);
      if (!plan.changes.length || dryRun || row.refused) continue;
      const edited = f.format === "toml" ? tomlWithHooks(t.text, parsed.doc, tagGroups(before, plan.hooks, plan.sources)) : jsonWithHooks(t.text, plan.hooks);
      if (edited.refuse) {
        row.refused = edited.refuse;
        continue;
      }
      const opened = openLedger2ForWrite(ctx.root, { now });
      if (opened.refuse) {
        row.refused = opened.refuse;
        continue;
      }
      row.backup = backup(ctx.root, host, f.file, t.bytes, now);
      // The ledger first: a launcher entry in the config always has its ledger item (what
      // uninstall removes). A config write that fails puts the ledger back as it was.
      const prior = structuredClone(opened.ledger);
      for (const a of plan.added.filter((x) => x.kind === "launcher")) {
        upsertItem(opened.ledger, { host, kind: "hook", file: f.file, locator: { hostEvent: a.hostEvent, event: a.event, script: launcher }, value: a.handler, preExisted: false, adopted: a.adopted, now });
      }
      try {
        await writeLedger2(ctx.root, opened.ledger);
      } catch (e) {
        row.refused = `the ledger couldn't be written (${e?.message ?? e}); the file was left as it was`;
        continue;
      }
      try {
        await writeChecked(f.file, edited.text, t.bytes);
      } catch (e) {
        await writeLedger2(ctx.root, prior).catch(() => {});
        throw e;
      }
      row.written = true;
    }
  }
  return { dryRun: Boolean(dryRun), files };
}
