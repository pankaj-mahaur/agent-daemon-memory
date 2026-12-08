# Public API

`agent-daemon-memory` has a small, versioned API for apps that host it. Import only these
entry points; everything else in the package is private and may change in any release.

| Import | What it gives |
|---|---|
| `agent-daemon-memory` / `agent-daemon-memory/api` | `API_VERSION`, `createMemory(opts)` |
| `agent-daemon-memory/hooks` | `runHook(event, input, ctx)` |
| `agent-daemon-memory/cli` | `runCli(argv, ctx)` |
| `agent-daemon-memory/mcp` | `startServer(opts)`, `SERVER_PATH` |
| `agent-daemon-memory/package.json` | the package's own metadata |

Deep imports (`agent-daemon-memory/src/...`, `.../dist/...`) are blocked by the
`exports` map and fail with `ERR_PACKAGE_PATH_NOT_EXPORTED`.

## createMemory(opts)

`opts`: `appId` (`"standalone"` or `"ad"`), `root` (state folder, default `AD_ROOT` or
`~/.agent-daemon`), `home`, `env`, `protect`, `excludeRoots`, `allowProjectInstall`.
Returns:

- `store`: `open()`, `close()`, `schemaVersion()`. `open()` resolves `true` (or `false`
  without a SQLite driver); it never hands out the database handle, so no caller can run
  SQL around the review gate.
- `record({ text, cwd, category, evidence, origin, provenance, sessionId })` (provenance defaults to `agent`; `user-*` is refused): saves a
  pending note; the new id, or null when it was already there
- `recall({ cwd, global, includePending })`: `{ rows, pending }`
- `rules`: `list({ projectId })`, `snapshot()`, `pause(token, opts)`, `finish(token, opts)`
- `review`: `pending({ cwd })`, `token({ ask, out })`, `accept(token, id)`, `reject(token, id)`,
  `guard()`. Accept, reject and pause need a token, which is issued only in the
  user's own terminal.

The review gates (`review.token`, `review.guard`, and every token- or terminal-gated
command `runCli` runs) read the real process: the real stdin/stdout TTY, the real
process-ancestry probe and dialog, and the agent-shell marker (`AD_TOOL_SHELL`) of the
real `process.env`. No option overrides them: `token` takes only `ask` and `out`,
`guard` takes nothing, `runCli` has no `isTTY`, and the `env` passed to `createMemory`,
`runCli`, `runHook` or `startServer` steers paths only. A gate refuses when either that
`env` or `process.env` carries the marker, and a child entry always inherits it. A token
is an object the review service issued in this process; any other value is refused.
- `projects`: `keysOf(cwd)`, `idOf(cwd)`
- `ingest`: `apply(opts)`, `sanitize(text)`, `isGeneratedPrompt(prompt)`
- `install`: `launcherPath()`, `hookCommand(event, { host })`, `guardStatus()`
- `doctor(opts)`

A store written by a newer version (its schema version above this one's) is never
opened, migrated or written: `store.open()`, `record()` and `recall()` reject with a
`StoreNewerError` whose `code` is `"AD_STORE_NEWER"` (`version`: the store's, `expected`:
this version's). Update the package to use the store. Hooks still exit 0 and keep
captures in the project's journal, and the MCP record tools save to that journal
instead of failing; the newer version adds them.

## runHook, runCli, startServer

- `runHook(event, input, { root, home, env, host, plugin })` runs the hook dispatcher
  in a child process the way a host does and resolves `{ code, output, raw }`.
- `runCli(argv, { root, home, env })` runs a CLI command in this process and resolves
  `{ code, lines }`. Its gates read the real terminal and `process.env` (above).
- `startServer({ root, home, env, cwd, project, host })` starts the MCP server over
  stdio and returns `{ pid, request(method, params), notify(method, params), stop() }`.

## Versioning

`API_VERSION` is 1. Any change to an exported name or arity bumps it;
`test/api-contract.test.mjs` holds the snapshot and fails until both change together.
