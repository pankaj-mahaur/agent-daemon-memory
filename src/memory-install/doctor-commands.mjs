// Doctor: hook and MCP entries that can't start on this machine.
//
//   command.missing   the entry's binary isn't on PATH (e.g. legacy `ad hook …`
//                     entries in a settings.json synced from another machine)
//   command.versioned the entry runs a version manager's versioned Node path
//   command.foreign   the entry names another OS's path (C:\… on Linux, /home/… on Windows)
//
// Every row carries an exact repair command. Reads only; fs/PATH injectable for tests.
import fs from "node:fs";
import path from "node:path";
import { claudeConfigDir, codexHomeDir } from "../env/host-dirs.mjs";
import { isVersionedNodePath } from "../install/node-path.mjs";
import { PRODUCT, command as pinned } from "../product.mjs";

const readText = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return null; } };
const readJson = (f) => { const t = readText(f); if (t == null) return null; try { return JSON.parse(t); } catch { return null; } };

/** Every hook/MCP command in the host configs → [{ file, kind, name, command, args }]. */
export async function collectEntries({ env = process.env, home, cwd = process.cwd() } = {}) {
  const out = [];
  const claudeDir = claudeConfigDir({ env, home });
  const hookFiles = [path.join(claudeDir, "settings.json"), path.join(claudeDir, "settings.local.json"), path.join(cwd, ".claude", "settings.json"), path.join(cwd, ".claude", "settings.local.json")];
  const codexDir = codexHomeDir({ env, home });
  hookFiles.push(path.join(codexDir, "hooks.json"));
  for (const file of [...new Set(hookFiles)]) {
    const j = readJson(file);
    for (const [event, groups] of Object.entries(j?.hooks ?? {})) {
      for (const g of Array.isArray(groups) ? groups : []) {
        for (const h of g?.hooks ?? []) if (typeof h?.command === "string") out.push({ file, kind: "hook", name: event, command: h.command, args: Array.isArray(h.args) ? h.args : null });
      }
    }
    for (const [name, s] of Object.entries(j?.mcpServers ?? {})) if (typeof s?.command === "string") out.push({ file, kind: "mcp", name, command: s.command, args: s.args ?? [] });
  }
  const claudeJson = path.isAbsolute(env.CLAUDE_CONFIG_DIR ?? "") ? path.join(claudeDir, ".claude.json") : path.join(home, ".claude.json");
  for (const [name, s] of Object.entries(readJson(claudeJson)?.mcpServers ?? {})) if (typeof s?.command === "string") out.push({ file: claudeJson, kind: "mcp", name, command: s.command, args: s.args ?? [] });
  const toml = readText(path.join(codexDir, "config.toml"));
  if (toml) {
    try {
      const { parse } = await import("smol-toml");
      const doc = parse(toml);
      const file = path.join(codexDir, "config.toml");
      for (const [name, s] of Object.entries(doc?.mcp_servers ?? {})) if (typeof s?.command === "string") out.push({ file, kind: "mcp", name, command: s.command, args: s.args ?? [] });
      // Hooks inline in config.toml ([[hooks.<Event>]] groups), next to hooks.json.
      for (const [event, groups] of Object.entries(doc?.hooks ?? {})) {
        if (!Array.isArray(groups)) continue;
        for (const g of groups) for (const h of g?.hooks ?? []) if (typeof h?.command === "string") out.push({ file, kind: "hook", name: event, command: h.command, args: Array.isArray(h.args) ? h.args : null });
      }
    } catch { /* config.parse reports it */ }
  }
  return out;
}

const PREFIX_WORDS = new Set(["exec", "command", "builtin", "time", "nohup"]);
/** The binary an entry starts: `command` when args are separate, else the shell line's first
 * word after VAR=value assignments and prefix words (exec, command, …). */
export function binaryOf(e) {
  if (e.args) return e.command;
  const re = /\s*(?:"([^"]*)"|'([^']*)'|(\S+))/y;
  let m;
  while ((m = re.exec(e.command))) {
    const w = m[1] ?? m[2] ?? m[3];
    if (m[3] !== undefined && (/^[A-Za-z_]\w*=/.test(w) || PREFIX_WORDS.has(w))) continue;
    return w;
  }
  return "";
}

const WIN_ABS = /^[A-Za-z]:[\\/]/;
const POSIX_HOME = /^\/(?:home|Users|mnt|usr|opt|root)\//;
/** True when `p` is an absolute path of the other OS family. */
export function isForeignPath(p, platform = process.platform) {
  if (typeof p !== "string") return false;
  return platform === "win32" ? POSIX_HOME.test(p) : WIN_ABS.test(p) || /^\\\\/.test(p);
}

/** Look a bare command name up on PATH (PATHEXT on Windows). */
export function onPath(name, { env = process.env, platform = process.platform, isFile = (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } } } = {}) {
  const win = platform === "win32";
  const pm = win ? path.win32 : path.posix;
  const exts = win ? ["", ...String(env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD").split(";")] : [""];
  for (const dir of String(env.PATH ?? env.Path ?? "").split(win ? ";" : ":").filter(Boolean)) {
    for (const x of exts) if (isFile(pm.join(dir, name + x))) return true;
  }
  return false;
}

/** The checks; `entries` injectable for fixture tests. */
export async function commandChecks({ env = process.env, home, cwd, platform = process.platform, entries, isFile, pathHas, suggestNode } = {}) {
  const list = entries ?? (await collectEntries({ env, home, cwd }));
  const exists = isFile ?? ((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } });
  const has = pathHas ?? ((n) => onPath(n, { env, platform, isFile: exists }));
  const repairOurs = pinned("repair");
  const rows = [];
  const where = (e) => `${e.kind} ${e.name} in ${e.file}`;
  const fixFor = (e, what) => (e.kind === "mcp" && e.name === PRODUCT.mcpServerKey ? repairOurs : `edit ${e.file} and ${what}`);
  const missing = [], versioned = [], foreign = [];
  for (const e of list) {
    const bin = binaryOf(e);
    if (!bin) continue;
    const paths = [bin, ...(e.args ?? [])];
    if (paths.some((p) => isForeignPath(p, platform))) {
      foreign.push(`${where(e)} names ${paths.find((p) => isForeignPath(p, platform))}: ${fixFor(e, "remove the entry (it came from another machine), or run install on this one")}`);
      continue;
    }
    if (isVersionedNodePath(bin)) {
      const good = (() => { try { return suggestNode?.(); } catch { return null; } })();
      const to = good && !isVersionedNodePath(good) ? good : "a shim or system node (see docs/install.md)";
      versioned.push(`${where(e)} runs ${bin}: ${fixFor(e, `change "${bin}" to "${to}"`)}`);
      continue;
    }
    const abs = path.isAbsolute(bin) || path.win32.isAbsolute(bin);
    const ok = abs ? exists(bin) : /[\\/]/.test(bin) || bin.startsWith("$") || has(bin);
    if (!ok) {
      const fix = bin === "ad" ? `npm install -g agent-daemon (provides ad), or edit ${e.file} and delete the \`ad hook\` entries` : fixFor(e, `install ${bin} or delete the entry`);
      missing.push(`${where(e)}: ${bin} not found: ${fix}`);
    }
  }
  // This terminal's PATH: a host started from the desktop may see less (or more).
  rows.push({ code: "command.missing", ok: !missing.length, note: missing.length ? `${missing.join("; ")} (checked against this terminal's PATH)` : "every hook/MCP command is on this terminal's PATH" });
  rows.push({ code: "command.versioned", ok: !versioned.length, note: versioned.length ? versioned.join("; ") : "no versioned Node paths" });
  rows.push({ code: "command.foreign", ok: !foreign.length, note: foreign.length ? foreign.join("; ") : "no other-OS paths" });
  const ignored = ["CLAUDE_CONFIG_DIR", "CODEX_HOME", "GEMINI_CLI_HOME"].filter((k) => env[k] && !path.isAbsolute(env[k]));
  rows.push({ code: "env.dirs", ok: !ignored.length, note: ignored.length ? `${ignored.map((k) => `${k}=${env[k]}`).join(", ")} ignored (not an absolute path): set it to an absolute path, e.g. export ${ignored[0]}="$PWD/${env[ignored[0]]}"` : "host config dir overrides are absolute or unset" });
  return rows;
}
