# Changelog

## Unreleased: moved from Agent-Daemon

- Docs: the README is now an install guide (quick start for Claude Code with or
  without the plugin, Codex with `/hooks` trust, per-OS notes, check, update,
  uninstall, privacy, troubleshooting). `docs/install.md` gains "Omarchy and
  version managers" (stable node path, desktop `PATH`, per-account config
  dirs). Links to pages that now live here point here.
- The memory product's code, scripts, tests and docs moved here from
  [Agent-Daemon](https://github.com/pankaj-mahaur/Agent-Daemon) with their git
  history. Runtime paths are unchanged (`src/`, `bin/`, `scripts/`, `test/`); the
  package template is `package/` and the docs are `docs/`.
- The published package gains an `exports` map: `agent-daemon-memory/src/*`
  resolves to `dist/src/*`, next to the `agent-daemon-memory` bin.
- The release workflow builds and publishes from this repository; the step that
  pushed a separate product repository is gone.
- No behaviour change. Earlier releases are in Agent-Daemon's CHANGELOG.
