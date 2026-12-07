// One place that says where each host keeps its user config.
//
//   Claude Code  CLAUDE_CONFIG_DIR (absolute) else ~/.claude
//   Codex        CODEX_HOME (absolute) else ~/.codex
//   Gemini CLI   GEMINI_CLI_HOME (absolute, holds .gemini/) else ~/.gemini
//
// Account launchers (for example Omarchy's agent-account-exec) set
// CLAUDE_CONFIG_DIR / CODEX_HOME per account, so every reader and writer must
// go through these helpers or it touches the wrong account. A relative value
// is ignored: it would resolve against whatever cwd a hook runs in.
import os from "node:os";
import path from "node:path";

const abs = (v) => (typeof v === "string" && v && path.isAbsolute(v) ? v : null);
const homeOf = (env, home) => home ?? env?.HOME ?? env?.USERPROFILE ?? os.homedir();

/** Claude Code's user config dir. */
export function claudeConfigDir({ env = process.env, home } = {}) {
  return abs(env.CLAUDE_CONFIG_DIR) ?? path.join(homeOf(env, home), ".claude");
}

/** Codex's home dir. */
export function codexHomeDir({ env = process.env, home } = {}) {
  return abs(env.CODEX_HOME) ?? path.join(homeOf(env, home), ".codex");
}

/** Gemini CLI's user dir. */
export function geminiDir({ env = process.env, home } = {}) {
  const g = abs(env.GEMINI_CLI_HOME);
  return g ? path.join(g, ".gemini") : path.join(homeOf(env, home), ".gemini");
}
