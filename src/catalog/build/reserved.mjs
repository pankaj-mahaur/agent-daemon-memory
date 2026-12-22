// The names no shipped item may take, in one place: the personal lint (scripts/check-flows-personal.mjs
// re-exports the lists) and the catalog build both read them, so the build never imports a script.

/**
 * Names no flows item may take: a bare `/<name>` would go to the host or to the memory plugin.
 * Host built-ins and bundled skills (the plan's list first), then the memory plugin's own names.
 */
export const RESERVED_HOST = Object.freeze([
  "loop", "review", "plan", "debug", "status", "verify", "ship", "init", "goal", "compact", "context", "clear", "memory",
  "run", "batch", "simplify", "code-review", "schedule", "security-review", "steward", "update-config", "keybindings-help",
  "claude-api", "workflow-authoring", "plugin-authoring", "fewer-permission-prompts",
  "help", "model", "config", "cost", "usage", "resume", "rewind", "login", "logout", "doctor", "export", "mcp", "permissions",
  "hooks", "agents", "skills", "plugin", "plugins", "bug", "vim", "theme", "add-dir", "release-notes", "pr-comments",
  "output-style", "todos", "recap", "session", "sessions", "fast", "effort", "login", "terminal-setup", "statusline",
]);
export const RESERVED_MEMORY = Object.freeze([
  "remember", "recall", "report", "forget", "restore", "mode", "verify-run", "verify-report", "verify-plan", "verify-trust", "verify-change",
  "install", "setup", "accept", "repair", "uninstall", "learnings", "rules", "safety", "view", "mistakes",
]);
export const RESERVED = Object.freeze([...new Set([...RESERVED_HOST, ...RESERVED_MEMORY])].sort());

/** Catalog ids with this start belong to the catalog's own skills. */
export const RESERVED_PREFIX = "catalog-";

/**
 * The content of catalog/shipped-names.json: every name that is taken, with the classes that take it.
 * Items may point at these with <<shipped:name>>, and no item may use one as its id.
 */
export function shippedNames({ pluginSkills = [], typedCommands = [], flowCommands = [], packSkills = [], hostBundled = [] } = {}) {
  const classes = {
    "host-bundled": hostBundled,
    "host-reserved": RESERVED_HOST,
    "memory-reserved": RESERVED_MEMORY,
    "flow-command": flowCommands,
    "pack-skill": packSkills,
    "plugin-skill": pluginSkills,
    "typed-command": typedCommands,
  };
  const names = {};
  for (const name of [...new Set(Object.values(classes).flat())].sort()) {
    names[name] = Object.keys(classes).filter((c) => classes[c].includes(name)).sort();
  }
  return { schema: 1, names };
}
