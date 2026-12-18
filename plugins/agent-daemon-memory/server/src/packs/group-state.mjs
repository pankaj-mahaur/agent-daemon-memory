// Can the pack group show on this machine? (packs-2 plan 3.5, "Who renders on each install"; spike S1 for Codex.)
// `packs status` and doctor ask; the hooks never do (they know which branch they are in).
//
//   Claude Code, plugin installed, no ad session-start entry   → "shows"        the tail hook inside runSessionStart renders it
//   Claude Code, plugin installed, an ad entry owns the start  → "shows-early"  the plugin's early branch renders it (mixed install)
//   Claude Code, no plugin, a launcher entry                   → "shows"
//   Claude Code, no plugin, an older `ad session-start` entry  → "cannot-show" the launcher defers to it and says nothing
//   Codex: an older `ad session-start` entry in hooks.json     → "cannot-show"; otherwise "shows" once the hook is trusted (doctor checks the trust)
//
// Node built-ins and hooks/routes.mjs only (the plugin ships both), so the plugin's own `packs status` can run it.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { claudeConfigDir, codexHomeDir } from "../env/host-dirs.mjs";
import { PRODUCT } from "../product.mjs";

export const CANNOT_SHOW_OLDER_AD = "pack lines cannot show: an older `ad session-start` entry owns session start (update ad, or remove its session-start entry)";
/** What "shows" means while no pack sends a line: the wiring is there, nothing is sent yet. */
export const NO_LINES_YET = "wired, no pack has a line yet";
/** What else a line needs, said once under the table: the group is not the wiring alone. */
export const LINE_CONDITIONS = "A line shows only when recall is on for the project and its switch is on (handoff.inject, map.inject), and not after /clear unless the handoff is fresh.";
export const CODEX_TRUST_NOTE = "on Codex the pack lines show only after you trust the plugin's hooks once: open Codex and run /hooks (an untrusted hook does not run, and says nothing)";

/** What Codex gets and does not (plan 3.7, decision D10): printed by `packs status` and doctor. */
export const CODEX_LIMITS = Object.freeze([
  "Codex gets the typed skills, the MCP tools, the session-start pack lines (once the hook is trusted in /hooks) and the plan-only write guard.",
  `Codex has no Stop or PreCompact hook for the packs: no automatic handoff draft and no Stop gate (type ${"$"}${PRODUCT.package}-handoff save to write the draft by hand), no reviewer agents, no skill usage log.`,
]);

/** The plugin's name@market key under enabledPlugins in Claude Code's user settings, read as plain JSON (null when unknown, e.g. a settings file with comments). */
function pluginEnabledFromSettings({ env, home }) {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(claudeConfigDir({ env, home }), "settings.json"), "utf8"));
    return Object.entries(j?.enabledPlugins ?? {}).some(([k, v]) => v === true && k.startsWith(`${PRODUCT.plugin}@`));
  } catch {
    return false;
  }
}

/**
 * → { claude: { state, note }, codex: { state, note } }   state: "shows" | "shows-early" | "cannot-show" | "not-set-up"
 * `pluginEnabled`: whether the Claude Code plugin is on (doctor knows it from hosts.mjs; left out, it is read from the settings file).
 */
export async function packGroupSurface({ env = process.env, home = os.homedir(), cwd = env.CLAUDE_PROJECT_DIR || process.cwd(), pluginEnabled, hasLines } = {}) {
  const R = await import("../hooks/routes.mjs");
  const lines = hasLines ?? (await import("./session-group.mjs")).hasPackLines();
  // "shows" is the wiring; say so while no pack has a line to send.
  const showsNote = (what) => (lines ? what : `${what} (${NO_LINES_YET})`);
  const plugin = pluginEnabled ?? pluginEnabledFromSettings({ env, home });
  let claude;
  try {
    if (plugin) {
      const adEntry = R.adStepInClaudeSettings("session-start", { env, home, cwd });
      claude = adEntry ? { state: "shows-early", note: showsNote("the plugin renders it itself: another ad entry owns session start here") } : { state: "shows", note: showsNote("shows") };
    } else if (R.legacyRunsStep("session-start", { host: "claude", env, home, cwd })) {
      claude = { state: "cannot-show", note: CANNOT_SHOW_OLDER_AD };
    } else if (R.launcherServes({ host: "claude-code", event: "session.start", step: "session-start", env, home, cwd })) {
      claude = { state: "shows", note: showsNote("shows") };
    } else {
      claude = { state: "not-set-up", note: "no session-start entry for Claude Code here (install the plugin or run setup)" };
    }
  } catch {
    claude = { state: "not-set-up", note: "not checked" };
  }
  let codex;
  try {
    const dir = codexHomeDir({ env, home });
    const hooksFile = path.join(dir, "hooks.json");
    const inline = (() => {
      try {
        return /^\s*\[(?:\[)?hooks\b/m.test(fs.readFileSync(path.join(dir, "config.toml"), "utf8"));
      } catch {
        return false;
      }
    })();
    if (R.legacyRunsStep("session-start", { host: "codex", env, home })) codex = { state: "cannot-show", note: CANNOT_SHOW_OLDER_AD };
    else if (!fs.existsSync(hooksFile) && !inline) codex = { state: "not-set-up", note: "no Codex hooks here (no hooks.json): run setup for Codex, then trust the hooks in /hooks" };
    else codex = { state: "shows", note: showsNote("shows once you trust the plugin's hooks in /hooks (an untrusted hook does not run, and says nothing)") };
  } catch {
    codex = { state: "not-set-up", note: "not checked" };
  }
  return { claude, codex };
}
