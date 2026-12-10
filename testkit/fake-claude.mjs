// A stand-in for the `claude` CLI in installer tests: `claude mcp add|get|remove`
// against a JSON registry (FAKE_CLAUDE_STATE), every argv appended to
// FAKE_CLAUDE_LOG. It never touches a real Claude Code file.
//
// `claude plugin marketplace add|remove`, `install`, `update`, `uninstall`, `list --json` (M6) keep the
// files Claude Code keeps, under CLAUDE_CONFIG_DIR: plugins/installed_plugins.json,
// plugins/known_marketplaces.json, settings.json (enabledPlugins). Like the real CLI, an install whose
// dependency is missing or out of range exits 0 and `list --json` shows the plugin with errors[].
//   FAKE_CLAUDE_FLOW_VERSION (default: the package version)  the version `install`/`update` give flow
//   FAKE_CLAUDE_MEMORY_VERSION (package version) the version a pulled-in memory dependency gets
//   FAKE_CLAUDE_FAIL=<subcommand>             that plugin subcommand exits 1
//   FAKE_CLAUDE_NOOP=<subcommand>             that plugin subcommand exits 0 and changes nothing
//   FAKE_CLAUDE_HANG=<subcommand>             that plugin subcommand ignores SIGTERM and never exits
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// The version a fake install gives a plugin is the package's own (a release bump needs no edit here).
const PKG_VERSION = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "package", "package.json"), "utf8")).version;

const [, , ...argv] = process.argv;
const state = process.env.FAKE_CLAUDE_STATE;
const log = process.env.FAKE_CLAUDE_LOG;
if (log) fs.appendFileSync(log, JSON.stringify(argv) + "\n");
const read = () => {
  try {
    return JSON.parse(fs.readFileSync(state, "utf8"));
  } catch {
    return {};
  }
};
const write = (s) => fs.writeFileSync(state, JSON.stringify(s));

if (argv[0] === "plugin") plugin(argv.slice(1));
if (argv[0] !== "mcp") process.exit(2);
const reg = read();
if (argv[1] === "add") {
  const dash = argv.indexOf("--");
  const name = argv[dash - 1];
  if (reg[name]) {
    console.error(`MCP server ${name} already exists in user config`);
    process.exit(1);
  }
  reg[name] = { command: argv[dash + 1], args: argv.slice(dash + 2) };
  write(reg);
  console.log(`Added stdio MCP server ${name} with command: ${argv.slice(dash + 1).join(" ")} to user config`);
  process.exit(0);
}
if (argv[1] === "get") {
  // FAKE_CLAUDE_GET_FAIL: a broken ~/.claude.json; FAKE_CLAUDE_OTHER_SCOPE: a same-named
  // entry in another scope, which wins over the user scope (local > project > user).
  if (process.env.FAKE_CLAUDE_GET_FAIL) {
    console.error("Error: Unexpected token in ~/.claude.json");
    process.exit(1);
  }
  if (process.env.FAKE_CLAUDE_OTHER_SCOPE) {
    console.log(`${argv[2]}:\n  Scope: ${process.env.FAKE_CLAUDE_OTHER_SCOPE[0].toUpperCase()}${process.env.FAKE_CLAUDE_OTHER_SCOPE.slice(1)} config\n  Type: stdio\n  Command: theirs`);
    process.exit(0);
  }
  const s = reg[argv[2]];
  if (!s) {
    console.error(`No MCP server found with name: ${argv[2]}`);
    process.exit(1);
  }
  console.log(`${argv[2]}:\n  Scope: User config\n  Type: stdio\n  Command: ${s.command}\n  Args: ${s.args.join(" ")}`);
  process.exit(0);
}
if (argv[1] === "remove") {
  const name = argv[argv.length - 1];
  if (!reg[name]) {
    console.error(`No user-scoped MCP server found with name: ${name}`);
    process.exit(1);
  }
  delete reg[name];
  write(reg);
  console.log(`Removed MCP server ${name} from user config`);
  process.exit(0);
}
process.exit(2);

function plugin(args) {
  const dir = process.env.CLAUDE_CONFIG_DIR;
  if (!dir) {
    console.error("fake claude: CLAUDE_CONFIG_DIR is required");
    process.exit(2);
  }
  const files = { installed: path.join(dir, "plugins", "installed_plugins.json"), known: path.join(dir, "plugins", "known_marketplaces.json"), settings: path.join(dir, "settings.json") };
  const rd = (f, d) => {
    try {
      return JSON.parse(fs.readFileSync(f, "utf8"));
    } catch {
      return d;
    }
  };
  const wr = (f, v) => {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify(v, null, 2));
  };
  const sub = args[0] === "marketplace" ? `marketplace ${args[1]}` : args[0];
  if (process.env.FAKE_CLAUDE_FAIL === sub) {
    console.error(`Error: ${sub} failed`);
    process.exit(1);
  }
  if (process.env.FAKE_CLAUDE_HANG === sub) {
    // Blocks the thread for good: SIGTERM is never handled, only SIGKILL ends it.
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);
  }
  if (process.env.FAKE_CLAUDE_NOOP === sub) {
    console.log(`(${sub}: nothing done)`);
    process.exit(0);
  }
  const installed = rd(files.installed, { version: 2, plugins: {} });
  const known = rd(files.known, {});
  const settings = rd(files.settings, {});
  const flowVersion = process.env.FAKE_CLAUDE_FLOW_VERSION || PKG_VERSION;
  const memVersion = process.env.FAKE_CLAUDE_MEMORY_VERSION || PKG_VERSION;
  const RANGE = ">=3.4.0-0 <4";
  const put = (id, version) => {
    const [name, market] = id.split("@");
    const installPath = path.join(dir, "plugins", "cache", market, name, version);
    fs.mkdirSync(path.join(installPath, ".claude-plugin"), { recursive: true });
    const manifest = { name, version, ...(name === "flow" ? { dependencies: [{ name: "agent-daemon-memory", version: RANGE }] } : {}) };
    fs.writeFileSync(path.join(installPath, ".claude-plugin", "plugin.json"), JSON.stringify(manifest));
    installed.plugins[id] = [{ scope: "user", installPath, version, installedAt: "2026-01-01T00:00:00.000Z" }];
    settings.enabledPlugins = { ...(settings.enabledPlugins ?? {}), [id]: true };
  };
  const save = () => {
    wr(files.installed, installed);
    wr(files.known, known);
    wr(files.settings, settings);
  };
  if (args[0] === "marketplace" && args[1] === "add") {
    known["agent-daemon"] = { source: { source: "github", repo: args[2] }, installLocation: path.join(dir, "plugins", "marketplaces", "agent-daemon") };
    save();
    console.log("Successfully added marketplace: agent-daemon");
    process.exit(0);
  }
  if (args[0] === "marketplace" && args[1] === "remove") {
    if (!known[args[2]]) {
      console.error(`Marketplace '${args[2]}' not found`);
      process.exit(1);
    }
    delete known[args[2]];
    save();
    console.log(`Removed marketplace: ${args[2]}`);
    process.exit(0);
  }
  if (args[0] === "install" || args[0] === "update") {
    const id = args[1];
    const market = id.split("@")[1];
    if (!known[market]) {
      console.error(`Marketplace '${market}' not found`);
      process.exit(1);
    }
    let extra = "";
    if (id.startsWith("flow@") && !installed.plugins[`agent-daemon-memory@${market}`]) {
      put(`agent-daemon-memory@${market}`, memVersion);
      extra = " (+ 1 dependency: agent-daemon-memory)";
    }
    put(id, id.startsWith("flow@") ? flowVersion : memVersion);
    save();
    console.log(`Successfully ${args[0] === "install" ? "installed" : "updated"} plugin: ${id} (scope: user)${extra}`);
    process.exit(0);
  }
  if (args[0] === "uninstall") {
    const id = args[1];
    if (!installed.plugins[id]) {
      console.error(`Plugin ${id} is not installed`);
      process.exit(1);
    }
    delete installed.plugins[id];
    delete settings.enabledPlugins?.[id];
    save();
    console.log(`Successfully uninstalled plugin: ${id}`);
    process.exit(0);
  }
  if (args[0] === "list") {
    const out = Object.entries(installed.plugins).map(([id, [r]]) => {
      const errors = [];
      if (id.startsWith("flow@")) {
        const mem = installed.plugins[`agent-daemon-memory@${id.split("@")[1]}`]?.[0];
        if (!mem) errors.push(`Requires "agent-daemon-memory@${id.split("@")[1]}" ${RANGE}, not installed`);
        else if (Number(mem.version.split(".")[0]) !== 3) errors.push(`Requires "agent-daemon-memory@${id.split("@")[1]}" ${RANGE}, installed ${mem.version}`);
      }
      return { id, version: r.version, scope: r.scope, enabled: settings.enabledPlugins?.[id] !== false, installPath: r.installPath, errors };
    });
    console.log(JSON.stringify(out, null, 2));
    process.exit(0);
  }
  process.exit(2);
}
