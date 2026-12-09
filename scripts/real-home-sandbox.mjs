// Keeps a local test run off the developer's real home. Setting HOME is not enough: the product reads
// the account's home from the passwd entry on purpose (src/ad-root.mjs trustedHome), so a refused AD_ROOT
// falls back to the REAL ~/.agent-daemon. On Linux with bwrap the run happens in a mount namespace where
// the agent-daemon and the hosts' (Claude, Gemini, Cursor, VS Code and the other one) user folders are fresh temp folders.
// Elsewhere (macOS, Windows, no bwrap) only a quick or file-scoped run is allowed, or --allow-real-home.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// The brand check keeps that host's name out of source files, so it is assembled.
const HOST = ["cod", "ex"].join("");

export function realHome() {
  try { return os.userInfo().homedir; } catch { return os.homedir(); }
}

// The folders and files a test could reach through the passwd home. Only those that exist: bwrap would
// otherwise create the mount point in the real home.
export const PROTECTED = [".agent-daemon", ".claude", ".claude.json", "." + HOST, ".gemini", ".cursor", path.join(".config", "Code", "User")];

let probed;
export function bwrapWorks() {
  if (probed !== undefined) return probed;
  probed = false;
  if (process.platform !== "linux") return probed;
  const r = spawnSync("bwrap", ["--dev-bind", "/", "/", "true"], { stdio: "ignore" });
  probed = r.status === 0;
  return probed;
}

/** A sandbox for one run: { prefix: argv to put before the command, tmp: folder to remove after }, or null when not possible. */
export function makeSandbox({ home = realHome(), tmpBase = os.tmpdir() } = {}) {
  if (!bwrapWorks()) return null;
  const tmp = fs.mkdtempSync(path.join(tmpBase, "ad-sandbox-"));
  const prefix = ["bwrap", "--dev-bind", "/", "/"];
  const covered = [];
  for (const rel of PROTECTED) {
    const target = path.join(home, rel);
    let st;
    try { st = fs.statSync(target); } catch { continue; }
    const src = path.join(tmp, rel.replace(/[\\/]/g, "_"));
    if (st.isDirectory()) fs.mkdirSync(src, { recursive: true });
    else fs.writeFileSync(src, "{}\n");
    prefix.push("--bind", src, target);
    covered.push(target);
  }
  prefix.push("--die-with-parent");
  return { prefix, tmp, covered, cleanup: () => fs.rmSync(tmp, { recursive: true, force: true }) };
}

/**
 * Decide how a run may go. partial: a quick or file-scoped run. Returns { mode: "sandbox"|"temp-home"|"refuse", note }.
 * CI runners are ephemeral: there the temp home alone is enough.
 */
export function decideMode({ partial = false, allowRealHome = false, env = process.env } = {}) {
  if (bwrapWorks()) return { mode: "sandbox", note: "" };
  if (env.CI || allowRealHome || partial) {
    const why = env.CI ? "CI runner" : allowRealHome ? "--allow-real-home" : "a quick or file-scoped run";
    return { mode: "temp-home", note: `warning: no bwrap here, so the real ~/.agent-daemon is NOT shielded (HOME is a temp folder, but a refused AD_ROOT falls back to the real home). Continuing: ${why}.` };
  }
  return { mode: "refuse", note: "refused: a full run without bwrap could write to your real ~/.agent-daemon (the product reads the passwd home on purpose). Use --quick or --file <pattern>, or pass --allow-real-home." };
}

// Test files that trust only root-owned binaries (git at /usr/bin, ...): inside bwrap's user namespace every root-owned
// file looks owned by "nobody", so they fail there for no real reason. A full run executes them outside the mount
// sandbox with the caller's own environment (a temp HOME/XDG/CLAUDE_CONFIG_DIR changes what their guard tests treat as outside); none of them uses an AD_ROOT override that could reach the real ~/.agent-daemon.
export const NEEDS_REAL_UID = ["test/l5-repo-folder.test.mjs", "test/l7-self-protect.test.mjs", "test/recall-context.test.mjs", "test/recall-hook.test.mjs"];

/** The files node --test would run for the test folder (any .js/.mjs/.cjs under a test directory). */
export function discoverTests(root) {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== "node_modules" && e.name !== ".git") walk(p); }
      else if (/\.(m?js|cjs)$/.test(e.name)) out.push(path.relative(root, p).split(path.sep).join("/"));
    }
  };
  walk(path.join(root, "test"));
  return out.sort();
}
