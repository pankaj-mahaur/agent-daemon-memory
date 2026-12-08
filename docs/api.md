# Public API

`agent-daemon-memory` has a small, versioned API for apps that host it. Import only these
entry points; everything else in the package is private and may change in any release.

| Import | What it gives |
|---|---|
| `agent-daemon-memory` / `agent-daemon-memory/api` | `API_VERSION`, `createMemory(opts)` |
| `agent-daemon-memory/hooks` | `dispatchHook(event, input, opts)`, `runHook(event, input, ctx)`, `HOOK_PATH` |
| `agent-daemon-memory/cli` | `runCli(argv, ctx)` |
| `agent-daemon-memory/mcp` | `startServer(opts)`, `SERVER_PATH` |
| `agent-daemon-memory/package.json` | the package's own metadata |

Deep imports (`agent-daemon-memory/src/...`, `.../dist/...`) are blocked by the
`exports` map and fail with `ERR_PACKAGE_PATH_NOT_EXPORTED`.

## createMemory(opts)

`opts`: `appId` (`"standalone"` or `"ad"`), `root` (state folder, default `AD_ROOT` or
`~/.agent-daemon`), `home`, `env`, `protect`, `excludeRoots`, `allowProjectInstall`.
Returns:

- `store`: `open()`, `close()`, `schemaVersion()`, and `store.sessions`:
  `upsert(row)`, `digestInfo(id)` (`{ status, digestedAt }` or null), `isDigested(id)`,
  `latestDigestedAt({ cwd })`, `settledStatuses` (the digest statuses that count as done).
  `open()` resolves `true` (or `false` without a SQLite driver); it never hands out the
  database handle, so no caller can run SQL around the review gate.
- `record({ text, cwd, category, evidence, origin, provenance, sessionId })` (provenance defaults to `agent`; `user-*` is refused): saves a
  pending note; the new id, or null when it was already there
- `recall({ cwd, global, includePending })`: `{ rows, pending }`
- `rules`: `list({ projectId })`, `snapshot()`, `pause(token, opts)`, `finish(token, opts)`,
  `remove(token, id)` (true when the rule was there)
- `review`: `pending({ cwd })`, `token({ ask, out })`, `accept(token, id)`, `reject(token, id)`,
  `guard()`, `archive(token, id, { cwd, memoryFile })` (an active note of the project,
  or a global one, stops being served; its memory-file line goes; rows changed),
  `promote({ ref, io, out })` (`fact:<id>` applies in every project once the user types
  `accept`; the exit code), `counts({ cwd })` (what waits for review there),
  `interactive({ cwd, onSkillProposal, ...opts })` (the review the CLI runs; the exit code).
  Accept, reject, pause, archive and remove need a token, which is issued only in the
  user's own terminal; archive and remove, like the CLI, also refuse in an agent's shell
  and without a terminal (an error with `code: "REVIEW_REFUSED"`). Skill proposals are
  the host's: `interactive` passes each one to `onSkillProposal({ name, file, content })`
  and leaves it queued, never accepting or deleting it.

The review gates (`review.token`, `review.guard`, and every token- or terminal-gated
command `runCli` runs) read the real process: the real stdin/stdout TTY, the real
process-ancestry probe and dialog, and the agent-shell marker (`AD_TOOL_SHELL`) of the
real `process.env`. No option overrides them: `token` takes only `ask` and `out`,
`guard` takes nothing, `runCli` has no `isTTY`, and the `env` passed to `createMemory`,
`runCli`, `runHook` or `startServer` steers paths only. A gate refuses when either that
`env` or `process.env` carries the marker, and a child entry always inherits it. A token
is an object the review service issued in this process; any other value is refused.
- `projects`: `keysOf(cwd)`, `idOf(cwd)`, `slugOf(cwd)`, `dataDir(cwd)` (where the
  project's capture files go; the folder isn't created, but outside a hook the call may
  register the project and adopt or move its older capture folder to the id-named one), `ensureIgnore(dir)` (writes `<dir>/.gitignore`
  when missing), `markOwnFolder(cwd)`, `ownFolderIsUsers(cwd)`
- `skills`: `recordExecution(row)`, `sample({ skillName, total })`,
  `needingEvolution({ minFailures, dayWindow })`
- `routeAdvice`: `record(event)`, `correlate({ sessionId, skillName, windowMinutes })`
  (`"followed"`, `"diverged"` or null), `stats({ days })`
- `stats({ cwd })`: store-wide counts; with `cwd`, `project` holds what that project's
  reader sees
- `learnings`: `search(query, { cwd, scope, limit, includePending })`,
  `recent({ cwd, limit, category })`. These and `representation` need `cwd`, or
  `global: true` for global notes only; other options are ignored and limits are capped
  at 100
- `user`: `representation({ cwd, global, format, compact, factLimit, learningLimit })`: the user's profile from notes in
  use (null when empty); `format: "markdown"` renders it as text ("" when empty)
- `ingest`: `run({ learnings, sessionId, cwd, source, sessionSummary, sessionFiles,
  availableSkills, summary, dryRun })` (strips `<private>` parts, classifies, applies to
  this store and writes the session-log line; `{ classified, applied, sessionLog }`),
  `screen(text)` (`{ verdict: "clean"|"suspicious", reasons }`), `apply(opts)`,
  `sanitize(text)`, `isGeneratedPrompt(prompt)`, `isInjectedContext(text)` (context a
  host injected, such as AGENTS.md, not the user's words)
- `maintenance`: `run({ budgetMs, compact })`: the one-time upkeep after an upgrade;
  what ran, or null without a store
- `safety`: `scan({ once })`: the check of older notes for secrets and instructions;
  with `once` (the default) null when it already ran
- `portability`: `exportStore({ dest, projectIds, slugs, globalMemory })`: a copy of
  this store for those projects (null: every project) at `dest` (must not exist);
  machine-local tables, unshared notes and other projects' rows stay behind; global
  tables go only with `globalMemory` (default: when every project goes).
  `inspect(path)`: read-only `{ schemaVersion, current, newer, tables, problems }`.
  `importStore({ src, token, dryRun, projects })`: merges a copy into this store;
  needs a review token, refused in an agent's shell or without a terminal and for a copy
  from a newer schema; every note arrives pending (or quarantined) and re-screened, its
  hashes recomputed; `projects` maps a copy's project id (or slug) to `{ id, dir }`;
  `dryRun` writes nothing
- `install`: `entries({ host })`: the hook and MCP entries of this package and of ad
  on `"claude-code"` (settings.json, the memory plugin's hooks, `.claude.json`) or
  `"codex"` (hooks.json, config.toml with inline `[hooks]`), honouring
  `CLAUDE_CONFIG_DIR` and `CODEX_HOME`, each classified (`legacy` marks ad's older
  forms); `adoptLegacy({ hosts, dryRun, adHook })`: rewrites `ad hook …`,
  `ad session-start`, `ad query-retrieve`, `ad digest` and `node …/runtime/bin/hook.mjs
  <event>` into launcher entries for memory steps and `--ad-only` entries for ad's steps
  (a backup of each file first, ledger items, a second run changes nothing, the user's
  own hooks untouched); `launcherPath()`, `hookCommand(event, { host })`, `guardStatus()`
- `doctor(opts)`

A store written by a newer version (its schema version above this one's) is never
opened, migrated or written: `store.open()`, `record()` and `recall()` reject with a
`StoreNewerError` whose `code` is `"AD_STORE_NEWER"` (`version`: the store's, `expected`:
this version's). Update the package to use the store. Hooks still exit 0 and keep
captures in the project's journal, and the MCP record tools save to that journal
instead of failing; the newer version adds them.

## dispatchHook, runHook, runCli, startServer

- `dispatchHook(event, input, { host, plugin, memoryOnly, stdout })` runs the hook
  dispatcher in this process (the body `bin/hook.mjs` wraps) and resolves
  `{ code: 0, output, text }`: `text` is exactly what the child would write to stdout,
  `output` its JSON (`{}` when there is none). `input` is the payload object or the raw
  stdin text (text that isn't JSON is handled as the child handles it); `stdout`, when
  given, also gets `text`. It never throws, never exits and never reads stdin. It reads
  the user's state from this process's `HOME` and environment, and sets `AD_HOOK_HOST`,
  `AD_HOOK_NO_MIGRATE` and `AD_HOOK_EVENT` for the call (restored after): run one call
  at a time.
- `HOOK_PATH`: the absolute path of this package's `bin/hook.mjs`.
- `runHook(event, input, { root, home, env, host, plugin })` runs the hook dispatcher
  in a child process the way a host does and resolves `{ code, output, raw }`.
- `runCli(argv, { root, home, env, commandName, out })` runs a CLI command in this
  process and resolves `{ code, lines }`. Its gates read the real terminal and
  `process.env` (above). `commandName` is how help, usage and notices
  name the commands (ad passes `"ad memory"`); the default is the package's pinned npx
  command (`npx -y agent-daemon-memory@<version>`). `out` gets each line as it is
  printed: a function gets the line, a writable (anything with `write`) gets the line and
  a newline; the default is `process.stdout`, `null` prints nothing. Besides the install
  and review commands, the verbs include `held [accept|release|drop <id>] [--all-projects]
  [--json]`, `assign <table>:<id> --project <folder>` / `assign --list` and `consolidate
  [--all-projects] [--dry-run] [--apply-merges] [--apply-stale]`, which behave as
  `ad memory held|assign|consolidate` (accepting, assigning and applying only in the
  user's own terminal).
- `startServer({ root, home, env, cwd, project, host })` starts the MCP server over
  stdio and returns `{ pid, request(method, params), notify(method, params), stop() }`.

## Versioning

`API_VERSION` is 2. Any change to an exported name or arity bumps it;
`test/api-contract.test.mjs` holds the snapshot and fails until both change together.

### What changed from v1

- v2 adds `dispatchHook` and `HOOK_PATH` to `agent-daemon-memory/hooks`, and to
  `createMemory()`: `store.sessions`, `skills`, `routeAdvice`, `stats`, `learnings`,
  `user` and the new `projects` verbs, `ingest.run`/`screen`/`isInjectedContext`,
  `review.archive`/`promote`/`counts`/`interactive`, `rules.remove`, `maintenance` and
  `safety`. Each memory reads and writes its own store,
  never a process-wide one. Nothing was
  removed or renamed: `runHook` and every v1 export work as before.
- Still v2 (no new name or arity): the `held`, `assign` and `consolidate` CLI verbs, and
  `runCli`'s `ctx.commandName` and `ctx.out`. `runCli` now streams to `process.stdout`
  unless `out` says otherwise.
- Host settings: a dispatcher entry that carries `--ad-only` is ad's own; this package's
  setup and repair never remove, rewrite or take it over.
