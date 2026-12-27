// The hosts the installer knows (P5.3: three; P5.4 adds rows). Facts from
// S-HOSTCFG (vendor docs, 19 Oct 2026).
//
//   claude-code  driver cli: `claude mcp add --scope user` (Claude Code rewrites
//                ~/.claude.json itself, so ad never edits it); default capture
//                hooks when ad init's hooks are in ~/.claude/settings.json, else tools;
//                the server reads CLAUDE_PROJECT_DIR (--host claude-code)
//   codex        driver toml: $CODEX_HOME/config.toml (default ~/.codex); capture tools
//                (its hooks need trust in Codex); the server binds to the session
//                folder. Codex passes servers only a fixed environment, so an
//                AD_ROOT you set goes into the entry's env
//   cursor       driver json: ~/.cursor/mcp.json; capture tools; --project
//                ${workspaceFolder} (Cursor expands it; home never counts as a project)
//
// ctx: { env, home, root (adRoot), node (absolute node), target (absolute launcher
//        or server file), viaLauncher, resolve(name) → resolved command | null }

import fs from "node:fs";
import path from "node:path";
import { parse as parseJsonc } from "jsonc-parser";
import { parse as parseToml } from "smol-toml";
import { entryAlive, installedSteps, ourHandlers } from "../hooks/routes.mjs";
import { PRODUCT } from "../product.mjs";
import { claudeConfigDir, codexHomeDir, geminiDir } from "../env/host-dirs.mjs";

export const SERVER_NAME = PRODUCT.mcpServerKey;

const exists = (p) => {
  try {
    fs.statSync(p);
    return true;
  } catch {
    return false;
  }
};

// A settings file read the way setup reads it (comments and trailing commas allowed).
function settingsJson(file) {
  const errors = [];
  const j = parseJsonc(fs.readFileSync(file, "utf8").replace(/^\u{FEFF}/u, ""), errors, { allowTrailingComma: true });
  if (errors.length) throw new Error("not JSON");
  return j;
}

/** ad init's hooks are in Claude Code's settings (the prompt hook captures there): a dispatcher route or an older entry. */
export function claudeHasAdHooks(home, env = {}) {
  try {
    // CLAUDE_CONFIG_DIR (an Omarchy agent account) moves the settings file.
    const j = settingsJson(path.join(claudeConfigDir({ env, home }), "settings.json"));
    // live: an older `ad hook …` entry counts only when `ad` resolves (synced settings, no ad: it never runs).
    return installedSteps(j?.hooks, { live: true, env: { ...process.env, ...env } }).has("user-prompt-extract");
  } catch {
    return false;
  }
}

/** True when Codex's hooks.json carries ad's prompt hook (it captures there, as Claude Code's does). */
export function codexHasAdHooks(home, env = {}) {
  try {
    const dir = codexHomeDir({ env, home });
    const live = { env: { ...process.env, ...env } };
    const ours = (hooks) => ourHandlers(hooks).some((o) => o.info.event === "prompt.submit" && entryAlive(o.info, live));
    let j = null;
    try {
      j = settingsJson(path.join(dir, "hooks.json"));
    } catch {
      // no hooks.json: config.toml's [hooks] may carry them
    }
    if (ours(j?.hooks)) return true;
    const toml = path.join(dir, "config.toml");
    return exists(toml) && ours(parseToml(fs.readFileSync(toml, "utf8"))?.hooks);
  } catch {
    return false;
  }
}

/**
 * Older `ad …` hook entries that can't run (the program, `ad` say, doesn't resolve:
 * settings synced from a machine with agent-daemon). Per host: {host, files, programs}. Never
 * removed here: install names them, doctor's command.missing lists each one.
 */
export function deadLegacyHooks(home, env = {}) {
  const live = { env: { ...process.env, ...env } };
  const programs = new Set();
  const dead = (hooks) => {
    const d = ourHandlers(hooks).filter((o) => o.info.kind === "legacy" && !entryAlive(o.info, live));
    for (const o of d) programs.add(o.info.program ?? "ad");
    return d.length > 0;
  };
  const read = (file, toml = false) => {
    try {
      return toml ? parseToml(fs.readFileSync(file, "utf8"))?.hooks : settingsJson(file)?.hooks;
    } catch {
      return null;
    }
  };
  const out = [];
  const claude = path.join(claudeConfigDir({ env, home }), "settings.json");
  if (dead(read(claude))) out.push({ host: "claude-code", files: [claude], programs: [...programs] });
  programs.clear();
  const cdir = codexHomeDir({ env, home });
  const codex = [path.join(cdir, "hooks.json"), path.join(cdir, "config.toml")].filter((f) => dead(read(f, f.endsWith(".toml"))));
  if (codex.length) out.push({ host: "codex", files: codex, programs: [...programs] });
  return out;
}

/** Every host's own config folder, env overrides included (L8: `learnings export` never writes into one). */
export function hostConfigDirs({ env = {}, home }) {
  return [claudeConfigDir({ env, home }), codexHomeDir({ env, home }), geminiDir({ env, home }), path.join(home, ".cursor")];
}

/**
 * The agent-daemon-memory plugin is enabled in Claude Code's user settings
 * (`enabledPlugins["<plugin>@<marketplace>"]: true`, the plugin named in product.mjs) → that key, else null.
 * One route per host: with the plugin, the installer leaves Claude Code alone.
 */
export function claudePluginEnabled(home, env = {}) {
  const dir = claudeConfigDir({ env, home });
  try {
    const j = settingsJson(path.join(dir, "settings.json"));
    return Object.entries(j?.enabledPlugins ?? {}).find(([k, v]) => v === true && k.startsWith(`${PRODUCT.plugin}@`))?.[0] ?? null;
  } catch {
    return null;
  }
}

// The optional packs an entry starts the server with (`--packs a,b`, or `--packs=a,b` as the server also reads it).
function packsAt(args) {
  const i = args.indexOf("--packs");
  if (i >= 0) return { at: i, size: 2, value: args[i + 1] };
  const j = args.findIndex((a) => String(a).startsWith("--packs="));
  return j < 0 ? null : { at: j, size: 1, value: String(args[j]).slice("--packs=".length) };
}
export const packsIn = (args) => String((Array.isArray(args) ? packsAt(args)?.value : "") ?? "").split(",").filter(Boolean);
export const packsOf = (entry) => packsIn(entry?.args);
/** The entry without its --packs argument: what is left must be exactly what ad wrote for the entry to still be ad's. */
export function withoutPacks(entry) {
  const found = Array.isArray(entry?.args) ? packsAt(entry.args) : null;
  return found ? { ...entry, args: entry.args.toSpliced(found.at, found.size) } : entry;
}
const packArgs = (packs) => (packs.length ? ["--packs", packs.join(",")] : []);
/** The entry with exactly these packs. */
export function withPacks(entry, packs) {
  const bare = withoutPacks(entry);
  return { ...bare, args: [...bare.args, ...packArgs(packs)] };
}

function args(ctx, host, capture, packs = [], extra = []) {
  // The stable launcher needs its verb (`run.mjs serve …`); a custom target (tests) is a server file.
  return ["--disable-warning=ExperimentalWarning", ctx.target, ...(ctx.targetIsLauncher ? ["serve"] : []), "--host", host, "--capture", capture, ...extra, ...packArgs(packs)];
}

export const HOSTS = Object.freeze([
  {
    id: "claude-code",
    name: "Claude Code",
    driver: "cli",
    detect(ctx) {
      if (ctx.resolve("claude")) return { found: true };
      // A ~/.claude folder without the CLI: show the command, run nothing.
      if (exists(claudeConfigDir({ env: ctx.env, home: ctx.home }))) return { found: true, manualOnly: true, why: "the claude command isn't on PATH" };
      return { found: false };
    },
    defaultCapture: (ctx) => (claudeHasAdHooks(ctx.home, ctx.env) ? "hooks" : "tools"),
    entry: (ctx, capture, packs) => ({ command: ctx.node, args: args(ctx, "claude-code", capture, packs) }),
    where: () => "`claude mcp add` (user scope)",
  },
  {
    id: "codex",
    name: "Codex",
    driver: "toml",
    file: (ctx) => path.join(codexHomeDir({ env: ctx.env, home: ctx.home }), "config.toml"),
    detect(ctx) {
      const dir = path.dirname(this.file(ctx));
      return { found: Boolean(ctx.resolve("codex")) || exists(dir) };
    },
    defaultCapture: () => "tools",
    entry(ctx, capture, packs) {
      const e = { command: ctx.node, args: args(ctx, "codex", capture, packs) };
      if (ctx.env.AD_ROOT && path.isAbsolute(ctx.env.AD_ROOT)) e.env = { AD_ROOT: ctx.env.AD_ROOT };
      return e;
    },
    where: (ctx) => ctx.display(HOSTS[1].file(ctx)),
  },
  {
    id: "cursor",
    name: "Cursor",
    driver: "json",
    file: (ctx) => path.join(ctx.home, ".cursor", "mcp.json"),
    detect: (ctx) => ({ found: exists(path.join(ctx.home, ".cursor")) }),
    defaultCapture: () => "tools",
    entry: (ctx, capture, packs) => ({ type: "stdio", command: ctx.node, args: args(ctx, "cursor", capture, packs, ["--project", "${workspaceFolder}"]) }),
    where: (ctx) => ctx.display(HOSTS[2].file(ctx)),
  },
  {
    // VS Code with Copilot: the user's portable MCP file, the docs' preferred
    // personal location (the profile mcp.json is the deprecated route). The
    // server starts in the open workspace folder, so it binds to that project.
    id: "vscode",
    name: "VS Code",
    driver: "json",
    file: (ctx) => path.join(ctx.env.COPILOT_HOME && path.isAbsolute(ctx.env.COPILOT_HOME) ? ctx.env.COPILOT_HOME : path.join(ctx.home, ".copilot"), "mcp-config.json"),
    detect(ctx) {
      const appData = ctx.env.APPDATA && path.isAbsolute(ctx.env.APPDATA) ? ctx.env.APPDATA : null;
      const config = ctx.env.XDG_CONFIG_HOME && path.isAbsolute(ctx.env.XDG_CONFIG_HOME) ? ctx.env.XDG_CONFIG_HOME : path.join(ctx.home, ".config");
      const userDirs = ["Code", "Code - Insiders"].flatMap((n) => [appData && path.join(appData, n, "User"), path.join(ctx.home, "Library", "Application Support", n, "User"), path.join(config, n, "User")]).filter(Boolean);
      return { found: Boolean(ctx.resolve("code")) || exists(path.dirname(this.file(ctx))) || userDirs.some(exists) };
    },
    defaultCapture: () => "tools",
    entry: (ctx, capture, packs) => ({ type: "stdio", command: ctx.node, args: args(ctx, "vscode", capture, packs) }),
    where: (ctx) => ctx.display(HOSTS[3].file(ctx)),
  },
  {
    // Gemini CLI: ~/.gemini/settings.json (GEMINI_CLI_HOME moves the .gemini
    // folder). `gemini mcp add` defaults to the project scope and overwrites an
    // existing name, so ad edits the user file itself, its own entry only. The
    // server starts in the CLI's folder and binds to that project. Gemini passes MCP
    // servers only safe variables (HOME, PATH, TMPDIR…), so an AD_ROOT you set goes
    // into the entry's env, as for Codex.
    id: "gemini",
    name: "Gemini CLI",
    driver: "json",
    file: (ctx) => path.join(geminiDir({ env: ctx.env, home: ctx.home }), "settings.json"),
    detect(ctx) {
      return { found: Boolean(ctx.resolve("gemini")) || exists(path.dirname(this.file(ctx))) };
    },
    defaultCapture: () => "tools",
    entry(ctx, capture, packs) {
      const e = { command: ctx.node, args: args(ctx, "gemini", capture, packs) };
      if (ctx.env.AD_ROOT && path.isAbsolute(ctx.env.AD_ROOT)) e.env = { AD_ROOT: ctx.env.AD_ROOT };
      return e;
    },
    where: (ctx) => ctx.display(HOSTS[4].file(ctx)),
  },
]);

export const hostById = (id) => HOSTS.find((h) => h.id === id) ?? null;
