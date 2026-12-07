# Changelog

## Unreleased: moved from Agent-Daemon

- The memory product's code, scripts, tests and docs moved here from
  [Agent-Daemon](https://github.com/pankaj-mahaur/Agent-Daemon) with their git
  history. Runtime paths are unchanged (`src/`, `bin/`, `scripts/`, `test/`); the
  package template is `package/` and the docs are `docs/`.
- The published package gains an `exports` map: `agent-daemon-memory/src/*`
  resolves to `dist/src/*`, next to the `agent-daemon-memory` bin.
- The release workflow builds and publishes from this repository; the step that
  pushed a separate product repository is gone.
- No behaviour change. Earlier releases are in Agent-Daemon's CHANGELOG.
