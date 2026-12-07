// Which node command to write into host hook/MCP configs.
//
// process.execPath is often a version manager's versioned install
// (~/.local/share/mise/installs/node/26.13.1/bin/node, ~/.nvm/versions/node/v22.x/...),
// and that path dies the day the manager upgrades or prunes it. So, in order:
//   0. process.execPath itself when it is not a versioned install;
//   a. a system node (/usr/bin, /usr/local/bin, /opt/homebrew/bin, %ProgramFiles%\nodejs)
//      whose version satisfies the package's engines;
//   b. a version-manager shim (mise, asdf, volta, nodenv), only when the version it gives
//      (asked from the home folder) satisfies engines: shims resolve per cwd, so a
//      project's pin can still hand a hook another version, which is why it comes second;
//   c. an unversioned node on an absolute PATH entry;
//   d. process.execPath, with a warning doctor shows.
// On Windows only node.exe counts: a .cmd shim needs a shell to start.
// Every probe goes through `fsx`/`versionOf` so tests never look at the real machine.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

/** Path fragments that mark a versioned (prunable) node install. */
const VERSIONED = [
  /[\\/]mise[\\/]installs[\\/]/i,
  /[\\/]\.?asdf[\\/]installs[\\/]/i,
  /nvm[\\/]versions[\\/]node[\\/]/i, // ~/.nvm, ~/.config/nvm, any NVM_DIR
  /[\\/]pnpm[\\/]nodejs[\\/]\d/i, // pnpm env use
  /[\\/]\.?nvs[\\/]node[\\/]\d/i,
  /[\\/]nvm[\\/]v?\d+\.\d+\.\d+[\\/]/i, // nvm-windows: %APPDATA%\nvm\v22.1.0\node.exe
  /[\\/]fnm[\\/]node-versions[\\/]/i,
  /[\\/]fnm_multishells[\\/]/i, // per-shell, gone when the shell closes
  /[\\/]\.volta[\\/]tools[\\/]image[\\/]/i,
  /[\\/]Volta[\\/]tools[\\/]image[\\/]/i,
  /[\\/]Cellar[\\/]node(@\d+)?[\\/]\d/i, // Homebrew's keg, not the /opt/homebrew/bin link
  /[\\/]\.nodenv[\\/]versions[\\/]/i,
  /[\\/]n[\\/]versions[\\/]node[\\/]/i,
];

/** True for a path inside a version manager's per-version install. */
export function isVersionedNodePath(p) {
  return typeof p === "string" && VERSIONED.some((r) => r.test(p));
}

/** "v22.16.1" / ">=22.16" → [22, 16, 1] (missing parts 0); null when there is no number. */
export function parseVersion(v) {
  const m = /(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(String(v ?? ""));
  return m ? [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)] : null;
}

/** True when version `v` is at least `min` ([major, minor, patch] or a string). */
export function meetsMin(v, min) {
  const a = parseVersion(v);
  const b = Array.isArray(min) ? [min[0] ?? 0, min[1] ?? 0, min[2] ?? 0] : parseVersion(min) ?? [0, 0, 0];
  if (!a) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return true;
}

const realFs = { isFile: (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } } };
const realVersionOf = (bin, { cwd } = {}) => {
  try {
    return execFileSync(bin, ["--version"], { encoding: "utf8", timeout: 3000, windowsHide: true, ...(cwd ? { cwd } : {}) }).trim();
  } catch {
    return null;
  }
};

/**
 * Resolve the node command for host configs.
 * → { command, source: "execPath" | "shim:<manager>" | "system" | "path" | "fallback", warning? }
 */
export function resolveNodeCommand({
  execPath = process.execPath,
  env = process.env,
  platform = process.platform,
  home,
  engines = ">=22.16",
  fsx = realFs,
  versionOf = realVersionOf,
} = {}) {
  const win = platform === "win32";
  const pm = win ? path.win32 : path.posix;
  const h = home ?? (win ? env.USERPROFILE : env.HOME) ?? "";
  const exe = win ? ["node.exe"] : ["node"];
  const first = (dir) => exe.map((n) => pm.join(dir, n)).find((f) => fsx.isFile(f));

  if (execPath && !isVersionedNodePath(execPath)) return { command: execPath, source: "execPath" };

  const ok = (bin, o) => meetsMin(versionOf(bin, o), engines);

  // a. a system node new enough
  const sys = win
    ? [env.ProgramFiles, env["ProgramFiles(x86)"]].filter(Boolean).map((d) => pm.join(d, "nodejs"))
    : ["/usr/bin", "/usr/local/bin", "/opt/homebrew/bin", "/opt/local/bin"];
  for (const dir of sys) {
    const f = first(dir);
    if (f && ok(f)) return { command: f, source: "system" };
  }

  // b. shims, version-checked from home
  const xdgData = env.XDG_DATA_HOME && pm.isAbsolute(env.XDG_DATA_HOME) ? env.XDG_DATA_HOME : h && pm.join(h, ".local", "share");
  const localAppData = env.LOCALAPPDATA ?? (h && pm.join(h, "AppData", "Local"));
  const shims = [
    ["mise", env.MISE_DATA_DIR ? pm.join(env.MISE_DATA_DIR, "shims") : null],
    ["mise", win ? localAppData && pm.join(localAppData, "mise", "shims") : xdgData && pm.join(xdgData, "mise", "shims")],
    ["asdf", env.ASDF_DATA_DIR ? pm.join(env.ASDF_DATA_DIR, "shims") : null],
    ["asdf", h && pm.join(h, ".asdf", "shims")],
    ["volta", env.VOLTA_HOME ? pm.join(env.VOLTA_HOME, "bin") : null],
    ["volta", h && pm.join(h, ".volta", "bin")],
    ["volta", win ? localAppData && pm.join(localAppData, "Volta", "bin") : null],
    ["nodenv", h && pm.join(h, ".nodenv", "shims")],
  ];
  for (const [mgr, dir] of shims) {
    if (!dir) continue;
    const f = first(dir);
    if (f && ok(f, { cwd: h || undefined })) return { command: f, source: `shim:${mgr}` };
  }

  // c. an unversioned node on PATH
  const sep = win ? ";" : ":";
  for (const dir of String(env.PATH ?? env.Path ?? "").split(sep).filter((d) => d && pm.isAbsolute(d))) {
    if (isVersionedNodePath(dir + pm.sep)) continue;
    const f = first(dir);
    if (f && !isVersionedNodePath(f) && ok(f)) return { command: f, source: "path" };
  }

  // d. nothing stable: the versioned path, flagged
  return {
    command: execPath,
    source: "fallback",
    warning: `${execPath} is a version manager's versioned Node; host configs break when it is upgraded or pruned. Install a shim (mise/asdf/volta) or a system Node matching ${engines}, then run repair.`,
  };
}
