// doctor's rows for the verification pack (verification plan P8), kept apart from
// doctor.mjs and doctor-product.mjs. Each row is { code, ok, note, host } and its note ends
// with what to do about it. Reads only what the installer owns: the plugin's folder, the
// launcher's copy and the ledger under adRoot, the host's skills folder, the hook entries
// setup wrote, and <adRoot>/verify. Never a file of the project (the repo) being worked on.
//
//   verify.engine    the engine is there: the plugin's server/verify.mjs, and the launcher's copy
//   verify.skills    the pack's six skills (and the verifier agent) per host, count and version
//   verify.guard     the trust guard's hook entry (plugin entry, and the one setup installed)
//   verify.settings  guard and recorder as set (`verify config`), the recorder's entry
//   verify.state     what <adRoot>/verify holds, and how much

import fs from "node:fs";
import path from "node:path";
import { VERIFY_PACK_SKILLS } from "./verify-pack.mjs";
import { codexSkillsRoot, liveSkill } from "./codex-skills.mjs";
import { installedPlugin } from "./doctor-product.mjs";
import { readItems } from "../memory/ledger-read.mjs";
import { launcherFile, distsFile, readDists, cmpVersion } from "../memory/launch/dists.mjs";
import { settingsFileNote, verifySetting } from "../verify/settings.mjs";
import { PRODUCT } from "../product.mjs";

// One separator however it was written (JSON and TOML double a Windows path's backslashes).
const slashes = (s) => String(s).replace(/\\+/g, "/");
const inside = (root, p) => {
  const rel = path.relative(path.resolve(root), path.resolve(p));
  return Boolean(rel) && !rel.startsWith("..") && !path.isAbsolute(rel);
};
const read = (f) => {
  try {
    return fs.readFileSync(f, "utf8");
  } catch {
    return null;
  }
};

/** Bytes and top-level entries under a folder, bounded (a huge tree is counted as far as the budget goes). */
export function folderSize(dir, budget = { files: 20_000 }) {
  let bytes = 0;
  let st;
  try {
    st = fs.statSync(dir);
  } catch {
    return 0;
  }
  if (st.isFile()) return st.size;
  if (!st.isDirectory()) return 0;
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return 0;
  }
  for (const n of names) {
    if (--budget.files < 0) break;
    bytes += folderSize(path.join(dir, n), budget);
  }
  return bytes;
}

const kb = (n) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(n ? 1 : 0, Math.round(n / 1024))} KB`);
/** Above this the state folder is worth a look (the evidence is pruned, so a big one is unusual). */
export const STATE_WARN_BYTES = 50 * 1024 * 1024;

/** The hook entries setup wrote for a host and event, and whether each is still in its config file. */
function hookEntries(ctx, host, event) {
  return readItems(ctx.root)
    .filter((i) => i.host === host && i.kind === "hook" && i.locator?.event === event)
    .map((i) => {
      const text = i.file && fs.existsSync(i.file) ? read(i.file) : null;
      const live = text !== null && slashes(text).includes(slashes(i.locator?.script ?? "\0")) && text.includes(event);
      return { item: i, live };
    });
}

/**
 * → [{ code, ok, note, host }]
 * @param {object} ctx  install's context (home, env, root, version, display, command)
 */
export function verifyChecks(ctx) {
  const rows = [];
  // advice: a row that is the user's own choice or only worth a look (shown with "!", never a failure).
  const add = (code, ok, note, host, advice = false) => rows.push({ code, ok, note, ...(host ? { host } : {}), ...(!ok && advice ? { advice: true } : {}) });
  const cmd = (verb) => (ctx.command ? ctx.command(verb) : verb);
  // The settings file is adRoot's own: the root this install uses, whatever AD_ROOT says.
  const env = { ...(ctx.env ?? process.env), AD_ROOT: ctx.root };
  const plugin = installedPlugin(ctx);
  const items = readItems(ctx.root);
  // The second host counts once setup ran for it (its hooks or skill folders are recorded): an MCP-only install has no pack to check.
  const codexSet = items.some((i) => i.host === "codex" && (i.kind === "hook" || i.kind === "skill-dir"));
  const launcher = fs.existsSync(launcherFile(ctx.root));

  // The engine.
  if (plugin?.installPath) {
    const there = fs.existsSync(path.join(plugin.installPath, "server", "verify.mjs"));
    add("verify.engine", there, there ? "the plugin carries the engine (server/verify.mjs)" : "the plugin has no verification engine (server/verify.mjs): update the plugin from Claude Code's /plugin menu", "claude-code");
  }
  if (launcher) {
    const dists = readDists(distsFile(ctx.root)).dists.filter((d) => d.route === "npm" && d.version && d.path && inside(ctx.root, d.path));
    const newest = dists.sort((a, b) => cmpVersion(b.version, a.version))[0];
    const there = Boolean(newest && fs.existsSync(path.join(newest.path, "bin", "verify.mjs")) && fs.existsSync(path.join(newest.path, "src", "verify", "cli.mjs")));
    // No copy of ours under adRoot (a clone runs from its own folder): the verb is still the launcher's, nothing to check here.
    if (newest) add("verify.engine", there, there ? `the launcher's verify verb runs ${PRODUCT.package} ${newest.version}` : `the launcher's copy ${ctx.display(newest.path)} has no verification engine: run ${cmd("setup --host codex")} again`, codexSet ? "codex" : undefined);
  }

  // The pack's skills.
  if (plugin?.installPath) {
    const have = VERIFY_PACK_SKILLS.filter((s) => fs.existsSync(path.join(plugin.installPath, "skills", s, "SKILL.md")));
    const agent = fs.existsSync(path.join(plugin.installPath, "agents", "verifier.md"));
    const full = have.length === VERIFY_PACK_SKILLS.length && agent;
    const v = plugin.version && plugin.version !== ctx.version ? `; the plugin is ${plugin.version}, this package ${ctx.version}` : "";
    add("verify.skills", full, full ? `${have.length}/${VERIFY_PACK_SKILLS.length} pack skills and the verifier agent in the plugin${plugin.version ? ` (${plugin.version})` : ""}${v}` : `${have.length}/${VERIFY_PACK_SKILLS.length} pack skills${agent ? "" : ", no verifier agent"} in the plugin: update the plugin from Claude Code's /plugin menu`, "claude-code");
  }
  if (codexSet) {
    const root = codexSkillsRoot(ctx);
    const state = VERIFY_PACK_SKILLS.map((name) => {
      const dir = path.join(root, name);
      if (!fs.existsSync(dir)) return { name, st: "missing" };
      const marker = (() => {
        try {
          return JSON.parse(fs.readFileSync(path.join(dir, ".ad-skill.json"), "utf8"));
        } catch {
          return null;
        }
      })();
      if (marker?.name !== name) return { name, st: "foreign" };
      if (marker.sha256 !== liveSkill(dir, name)?.sha256) return { name, st: "edited", version: marker.version };
      return { name, st: marker.version === ctx.version ? "current" : "stale", version: marker.version };
    });
    const count = (st) => state.filter((s) => s.st === st).length;
    const current = count("current");
    const parts = [];
    if (count("stale")) parts.push(`${count("stale")} from an older version (${[...new Set(state.filter((s) => s.st === "stale").map((s) => s.version))].join(", ")})`);
    if (count("edited")) parts.push(`${state.filter((s) => s.st === "edited").map((s) => s.name).join(", ")} changed by you (kept as it is)`);
    if (count("foreign")) parts.push(`${state.filter((s) => s.st === "foreign").map((s) => s.name).join(", ")} not ad's (kept as it is)`);
    const missing = state.filter((s) => s.st === "missing").map((s) => s.name);
    if (missing.length) parts.push(`missing: ${missing.join(", ")}`);
    // Folders from an older version only (the package updated, setup not run again): advice. A missing one is a failure.
    const ok = current + count("edited") + count("foreign") === VERIFY_PACK_SKILLS.length;
    const fix = ok ? "" : `: run ${cmd("setup --host codex")}`;
    add("verify.skills", ok, `${current}/${VERIFY_PACK_SKILLS.length} pack skills current in ${ctx.display(root)} (${ctx.version})${parts.length ? `; ${parts.join("; ")}` : ""}${fix}`, "codex", !missing.length);
  }

  // The guard's hook entry.
  const guardSet = verifySetting("guard", { env });
  if (plugin?.installPath) {
    const hooks = read(path.join(plugin.installPath, "hooks", "hooks.json"));
    let has = false;
    try {
      const j = JSON.parse(hooks ?? "null");
      has = (j?.hooks?.PreToolUse ?? []).some((g) => /Write|Edit/.test(String(g?.matcher ?? "")) && (g?.hooks ?? []).some((h) => [h?.command, ...(h?.args ?? [])].join(" ").includes("tool.before")));
    } catch {
      has = false;
    }
    add("verify.guard", has, has ? "the plugin's trust guard entry (PreToolUse on the edit tools) is there" : "the plugin has no trust guard entry: update the plugin from Claude Code's /plugin menu", "claude-code");
  }
  for (const host of ["claude-code", "codex"]) {
    const hostItems = items.filter((i) => i.host === host && i.kind === "hook");
    if (!hostItems.length) continue;
    const entries = hookEntries(ctx, host, "tool.before");
    const live = entries.some((e) => e.live);
    // On Windows the second host's hooks each start a shell: setup adds the tool.before entry with your first rule, not before.
    if (!entries.length && host === "codex" && (ctx.platform ?? process.platform) === "win32") {
      add("verify.guard", false, "no tool.before entry yet: on Windows setup adds it with your first rule (each hook starts a shell), so the trust guard is not active for this host until then", host, true);
      continue;
    }
    add("verify.guard", live, live ? "the entry setup installed (tool.before) is in the host's config" : `setup's tool.before entry is ${entries.length ? "gone from the host's config" : "not installed"}: run ${cmd(`setup --host ${host}`)}`, host);
  }

  // Settings: guard and recorder as set, and the recorder's entry. `verify config` is the one way to change them.
  const recorder = verifySetting("recorder", { env });
  add("verify.settings", guardSet === "on", guardSet === "on" ? `guard on, recorder ${recorder} (change in your own terminal: ${cmd("verify config guard=on|off recorder=on|off")})` : `the trust guard is off (verify config): turn it back on with ${cmd("verify config guard=on")}`, undefined, true);
  // A settings file that loosens the guard or the Stop check but isn't signed by this install (an older file, or one written
  // by anything but `verify config`): its loosening is ignored. Say so, so the user isn't surprised by a guard that stays on.
  const fileNote = settingsFileNote({ env });
  if (fileNote) add("verify.settings.unsigned", true, `the verify settings file asks to loosen the guard or the Stop check, but this install didn't sign it (${fileNote === "bad-seal" ? "its signature doesn't match" : "it is from before signed settings, or was not written by `verify config`"}), so it is ignored: run ${cmd("verify config guard=off")} (or stopcheck=warn|off) in your own terminal to set it again`);
  if (recorder === "on") {
    for (const host of ["claude-code", "codex"]) {
      if (!items.some((i) => i.host === host && i.kind === "hook")) continue;
      const entries = hookEntries(ctx, host, "tool.after");
      const live = entries.some((e) => e.live);
      add("verify.recorder", live, live ? "the recorder's entry (tool.after) is in the host's config" : `the recorder is on but its tool.after entry isn't installed: run ${cmd(`setup --host ${host}`)}`, host);
    }
  }

  // What the engine keeps.
  const dir = path.join(ctx.root, "verify");
  if (fs.existsSync(dir)) {
    const bytes = folderSize(dir);
    let projects = 0;
    try {
      projects = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).length;
    } catch {
      projects = 0;
    }
    const big = bytes > STATE_WARN_BYTES;
    add("verify.state", !big, `${ctx.display(dir)}: ${kb(bytes)}, ${projects} project${projects === 1 ? "" : "s"}${big ? `; larger than expected (evidence is pruned): delete the folder, or run ${cmd("uninstall --purge-data")}` : " (summaries and evidence; uninstall --purge-data removes it)"}`, undefined, true);
  }
  return rows;
}
