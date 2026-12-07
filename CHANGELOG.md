# Changelog

## Unreleased: moved from Agent-Daemon

- Public API, version 1 (docs/api.md): `agent-daemon-memory` and `/api` (`API_VERSION`, `createMemory`), `/hooks` (`runHook`), `/cli` (`runCli`), `/mcp` (`startServer`). The `exports` map now names only these and `./package.json`: deep imports such as `agent-daemon-memory/src/*` no longer resolve. A contract test snapshots the names and arities and installs the packed package into a temp project.
- Docs: the README is now an install guide (quick start per host, per-OS notes,
  check, update, uninstall, privacy, troubleshooting). Links to pages that now
  live here point here.
- Install no longer writes a version manager's versioned Node path into host configs (shim, system Node or PATH node instead); every reader of a host config dir honours its env override (CLAUDE_CONFIG_DIR and the like) through one helper; doctor flags hook/MCP commands that are missing from PATH, use a versioned Node, or name another OS's path. See docs/install.md (Omarchy, mise).
- The memory product's code, scripts, tests and docs moved here from
  [Agent-Daemon](https://github.com/pankaj-mahaur/Agent-Daemon) with their git
  history. Runtime paths are unchanged (`src/`, `bin/`, `scripts/`, `test/`); the
  package template is `package/` and the docs are `docs/`.
- The release workflow builds and publishes from this repository; the step that
  pushed a separate product repository is gone.
- No behaviour change. Earlier releases are in Agent-Daemon's CHANGELOG.
