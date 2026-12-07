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

- `store`: `open()`, `close()`, `schemaVersion()`
- `record({ text, cwd, category, evidence, origin, provenance, sessionId })` (provenance defaults to `agent`; `user-*` is refused): saves a
  pending note; the new id, or null when it was already there
- `recall({ cwd, global, includePending })`: `{ rows, pending }`
- `rules`: `list({ projectId })`, `snapshot()`, `pause(token, opts)`, `finish(token, opts)`
- `review`: `pending({ cwd })`, `token(opts)`, `accept(token, id)`, `reject(token, id)`,
  `guard(opts)`. Accept, reject and pause need a token, which is issued only in the
  user's own terminal.
- `projects`: `keysOf(cwd)`, `idOf(cwd)`
- `ingest`: `apply(opts)`, `sanitize(text)`, `isGeneratedPrompt(prompt)`
- `install`: `launcherPath()`, `hookCommand(event, { host })`, `guardStatus()`
- `doctor(opts)`

## runHook, runCli, startServer

- `runHook(event, input, { root, home, env, host, plugin })` runs the hook dispatcher
  in a child process the way a host does and resolves `{ code, output, raw }`.
- `runCli(argv, { root, home, env })` runs a CLI command in this process and resolves
  `{ code, lines }`.
- `startServer({ root, home, env, cwd, project, host })` starts the MCP server over
  stdio and returns `{ pid, request(method, params), notify(method, params), stop() }`.

## Versioning

`API_VERSION` is 1. Any change to an exported name or arity bumps it;
`test/api-contract.test.mjs` holds the snapshot and fails until both change together.
