# Public API

`agent-daemon-memory` has a small, versioned API for apps that host it. Import only these
entry points; everything else in the package is private and may change in any release.

| Import | What it gives |
|---|---|
| `agent-daemon-memory` / `agent-daemon-memory/api` | `API_VERSION`, `createMemory(opts)` |
| `agent-daemon-memory/hooks` | `dispatchHook(event, input, opts)`, `runHook(event, input, ctx)`, `HOOK_PATH`, `launcherServes(opts)`, `closeHooks()` |
| `agent-daemon-memory/cli` | `runCli(argv, ctx)` |
| `agent-daemon-memory/mcp` | `startServer(opts)`, `SERVER_PATH` |
| `agent-daemon-memory/text` | pure text helpers, no store (below) |
| `agent-daemon-memory/package.json` | the package's own metadata |

Deep imports (`agent-daemon-memory/src/...`, `.../dist/...`) are blocked by the
`exports` map and fail with `ERR_PACKAGE_PATH_NOT_EXPORTED`.

## createMemory(opts)

`appId` is a label that picks the host's behaviour (ad's raw readers and writes), not a
trust boundary: any code in the process can pass `"ad"`. The trust boundary is the review
gate (the user's own terminal and a review token), which no option bypasses.

`opts`: `appId` (`"standalone"` or `"ad"`), `root` (state folder, default `AD_ROOT` or
`~/.agent-daemon`), `home`, `env`, `protect`, `excludeRoots`, `allowProjectInstall`.
Returns:

- `store`: `open()`, `close()`, `schemaVersion()`, and `store.sessions`:
  `upsert(row)`, `digestInfo(id)` (`{ status, digestedAt }` or null), `isDigested(id)`,
  `latestDigestedAt({ cwd })`, `settledStatuses` (the digest statuses that count as done),
  `list({ cwd, slug, status, limit })` (recent sessions, newest first, with `edits`, `digestStatus`,
  `digestReason`, `digestedAt`; every project unless `cwd` or `slug` names one).
  `open()` resolves `true` (or `false` without a SQLite driver); it never hands out the
  database handle, so no caller can run SQL around the review gate.
- `record({ text, cwd, category, evidence, origin, provenance, sessionId })` (provenance defaults to `agent`; `user-*` is refused): saves a
  pending note; the new id, or null when it was already there
- `recall({ cwd, global, includePending })`: `{ rows, pending }`. `rows` holds unreviewed notes too
  (`status: "pending"`); `pending` lists every unreviewed one, so a note in use is in both.
  `recall.brief({ cwd, budget })`: read-only, the session brief session start would send
  for the project: `{ text, tokens, ids, notes, fallback, allowed }` (`allowed` false when
  recall is off there; the text is built anyway). Nothing is claimed or recorded and no
  context job starts; null without a SQLite driver
- `rules`: `list({ projectId })`, `snapshot()`, `pause(token, opts)`, `finish(token, opts)`,
  `remove(token, id)` (true when the rule was there), `switch(token, { now })` (the rule
  switch a tokened rule write runs after it: ad's Claude Code rules check covers Read while an
  .env rule is in force and goes back to its resting values when none is; with `token` null
  it only raises and restores fail-open, lowering needs a review token; refused in an agent's
  shell and without a terminal; `{ changed, active, readMatcher, pendingLower, restored, why }`;
  on Windows the first rule also sets up the other host's check. Removing a rule itself still takes the typed code, as before)
- `review`: `pending({ cwd })`, `token({ ask, out })`, `accept(token, id)`, `reject(token, id)`,
  `guard()`, `terminalProof()` (read-only, mints nothing: `{ ok: true, verdict }` or
  `{ ok: false, why }` with why `"AD_TOOL_SHELL"`, `"no terminal"` or `"<agent> runs it"`,
  the check ad init makes before it writes hook entries; an ancestry verdict of `"unknown"`
  counts as ok, as in ad init), `archive(token, id, { cwd, memoryFile })` (an active note of the project,
  or a global one, stops being served; its memory-file line goes; rows changed),
  `promote({ ref, io, out })` (`fact:<id>` applies in every project once the user types
  `accept`; the exit code), `counts({ cwd })` (what nobody reviewed there),
  `interactive({ cwd, onSkillProposal, offerSafety, afterRules, ...opts })` (the review the
  CLI runs; the exit code; `offerSafety: true` offers the starter safety policy once after the
  rule step, the package's own offer with the run's token; `afterRules({ out, ask })` is the
  host's own step after it, with no token and no store handle; a raw `afterRuleStep` is dropped),
  `held({ cwd | slug, limit })` and `heldCount({ cwd | slug })` (read-only: the notes held
  back from that one project's sessions, pending or quarantined, as `held` lists them:
  `{ ref, kind, id, project, status, why, at, preview }`, previews neutralized and secrets
  redacted; the `slug` form reads any project's notes, so it is appId `"ad"` only; limit capped at 500; `[]` / 0 without a SQLite driver),
  `remember(token, text, { cwd })` (appId `"ad"` only: the note the user typed, such as
  ad's `/remember`, stored and accepted at once in the project, provenance `user-cli`, as
  the CLI `remember` does in the user's terminal; a secret is refused, an instruction-like
  note is quarantined; `{ status, id }`, status `accepted`, `accepted-before`,
  `quarantined`, `refused-secret`, `empty` or `too-long`). A token issued more than 10
  minutes before is refused: ask the user for a new one.
  Accept, reject, pause, archive, remove and remember need a token, which is issued only in the
  user's own terminal; archive, remove and remember, like the CLI, also refuse in an agent's shell
  and without a terminal (an error with `code: "REVIEW_REFUSED"`). Skill proposals are
  the host's: `interactive` passes each one to `onSkillProposal({ name, file, content })`.
  Its answer may decide it inline: `{ decision: "accept"|"reject"|"skip", note, apply }`
  (or just the decision string). The host's callback must ask the user about that one
  proposal (ad's review UI does); a token proves only the user's own terminal, not that the
  user saw the proposal, so the package also asks, per proposal, for the decision to be
  typed (`Type accept to confirm`). Then the review token, as for any accept. With both,
  the file leaves the queue first (moved to `applied/`, or deleted on reject), then
  `apply({ decision, token })` runs (the host's own change); an `apply` that throws puts
  the file back, and a file that can't be moved or deleted means `apply` never runs, so a
  proposal is never applied and still queued. A skip, any other answer, a throw, an
  answer not typed or a refused token leaves it queued. The token handed to `apply` is a
  review token like any other: the host may use it for the other gated writes of that
  review, such as `proposals.resolve` to record the decision.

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
  when missing), `markOwnFolder(cwd)`, `ownFolderIsUsers(cwd)`,
  `migrateReport({ cwd })` (read-only, what `ad memory migrate` reports: `{ projectId,
  slug, projects, unassigned: { project, store }, sharedSlug }`, the rows per table still
  without a project id in this project and store-wide; null without a SQLite driver),
  `migrate(token)` (the write: every row that can be placed gets its project id; needs a
  review token, refused in an agent's shell and without a terminal)
- `skills`: `recordExecution(row)`, `sample({ skillName, total })`,
  `needingEvolution({ minFailures, dayWindow })`, `failures({ skillName, days, limit })`
  (runs with `succeeded = 0` in the last `days`, default 30, newest first)
- `proposals`: `list({ status, kind, limit })` (newest first), `record({ kind, title,
  description, diff, sourceSession, sourceRunId })` (appId `"ad"` only, else an error
  with `code: "AD_ONLY"`; the row is always `queued`: any other `status` is refused, a
  proposal is resolved only by its review; the new id), `resolve(token, id, { status, note })`
  (appId `"ad"` only: the user's decision from ad's own review, `"accepted"` or
  `"rejected"`, with `resolvedAt` and the note; needs a review token, refused in an agent's
  shell and without a terminal; true when a queued row changed, a decided row stays)
- `routeAdvice`: `record(event)`, `correlate({ sessionId, skillName, windowMinutes })`
  (`"followed"`, `"diverged"` or null), `stats({ days })`, `followedSessions({ days, limit })`
  (read-only: `[{ sessionId, skill, at }]`, the sessions where the advised skill ran)
- `stats({ cwd })`: store-wide counts; with `cwd`, `project` holds what that project's
  reader sees
- `learnings`: `forget(token, id, { cwd, removeRule, memoryFile })` (ad's `/memory forget`:
  archived as `review.archive` does, its memory-file lines gone; a rule the note owned stays
  unless `removeRule: true`, then the user confirms its removal with the typed code in this
  terminal; review token, refused in an agent's shell and without a terminal; `{ archived,
  rulesRemoved, rulesKept, notes }`; `memoryFile` may name only the project's memory file
  or `user.md`), `search(query, { cwd, scope, limit, includePending })`,
  `recent({ cwd, limit, category })`. These and `representation` need `cwd`, or
  `global: true` for global notes only; other options are ignored and limits are capped
  at 100. `list({ cwd | slug | global | all, status, category, origin, limit, offset })`: the
  notes of exactly one scope (`all: true`, appId `"ad"` only: every project's rows, for ad's
  viewer, their text and evidence always rendered with `safeNoteText`, raw for no one;
  `cwd` and `slug` may also be lists, their projects' rows together). Rows carry
  `derivation`, `observedCount`, `retrievalCount`, `sessionId` and `captureRef`.
  `excludeQuarantinedPending: true` leaves out pending rows the screen parked (`applied_to`
  starting `quarantined`); `since: { sessionId }` or `since: { captureRef }` keeps the notes
  that session or capture recorded (`cwd`: the project's slug and id; `slug`: rows of that slug;
  `global: true`: rows with no project), newest first, `active` and `pending` unless
  `status` (a status or a list) names others; reported status as review reports it (an
  unaccepted `active` row reads `pending`); limit capped at 500. With appId `"ad"` the
  text is raw and any status may be asked for; any other appId may ask only for `active`,
  `pending`, `provisional` and `forget-requested` (others: `code: "AD_ONLY"`) and gets
  text and evidence as an agent is shown them (`safeNoteText`: an instruction-like note is
  withheld)
- `user`: `representation({ cwd, global, scope, format, compact, safeText, factLimit, learningLimit })`: the user's profile from notes in
  use (null when empty); `format: "markdown"` renders it as text ("" when empty).
  `scope: "global"` with `cwd` gives the global notes as that project sees them (what
  session-start's profile shows), without `cwd` it is `global: true`; `safeText: true`
  renders each line as session-start does (an instruction-like note is withheld)
  instead of the default neutralizing
- `ingest`: `run({ learnings, sessionId, cwd, source, sessionSummary, sessionFiles,
  availableSkills, summary, dryRun, logReason })` (`logReason`: the host's triage reason for
  the session-log line, control characters and line breaks made spaces, capped at 200,
  default `source`; strips `<private>` parts, classifies, applies to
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
  `dryRun` writes nothing. Also `exportStore({ to })` (`to` = `dest`; a store from a newer
  version is refused with `AD_STORE_NEWER`) and `importStore(token, { from | src, dryRun,
  projects })`. The copy is `VACUUM INTO`, so the WAL's content is in it.
- `install`: `entries({ host })`: the hook and MCP entries of this package and of ad
  on `"claude-code"` (settings.json, the memory plugin's hooks, `.claude.json`) or
  `"codex"` (hooks.json, config.toml with inline `[hooks]`), honouring
  `CLAUDE_CONFIG_DIR` and `CODEX_HOME`, each classified (`legacy` marks ad's older
  forms); `adoptLegacy({ hosts, dryRun, adHook })`: rewrites `ad hook …`,
  `ad session-start`, `ad query-retrieve`, `ad digest` and `node …/runtime/bin/hook.mjs
  <event>` into launcher entries for memory steps and `--ad-only` entries for ad's steps
  (a backup of each file first, ledger items, a second run changes nothing, the user's
  own hooks untouched). Session start is both halves' step: an older `ad session-start`, or an
  unmarked ad dispatcher `session.start` entry, becomes a launcher entry and ad's `--ad-only`
  entry, so ad's half survives; without ad's dispatcher path (`adHook`, or one of ad's
  dispatcher entries in the file) it is kept as it is. Nothing is written while the launcher
  file isn't installed (each changed file's `refused` says so: run setup first). A dry run
  writes nothing and each file's row carries `hooks`, the hooks map the file would hold.
  `ledger()`: read-only, what setup recorded (`{ v1, items }`).
  `adoptLauncher(handlers, { file })`: `ad init` replaced the launcher's Claude Code
  entries in `file` (default the user's `settings.json`, `CLAUDE_CONFIG_DIR` honoured) with
  its own dispatcher routes; their ledger items are dropped so memory uninstall leaves them,
  each only when the file shows it: the launcher entry is gone from that host event or ad's
  dispatcher serves it there. `file` may be only that settings.json or, with `cwd`, the
  project's `.claude/settings.json` / `settings.local.json`
  (`handlers`: `[{ hostEvent, event, script }]`, script absolute; under the ledger lock;
  the user's own terminal only; the number dropped). `restoreFailOpen()`: a rules check a
  3.2.0 install raised to `onFailure: "block"` gets its earlier values back from the ledger
  (no token, never raises; the user's own terminal only; `{ restored: false, changed: false
  }` when nothing was raised, else the switch's result).
  `launcherPath()`, `hookCommand(event, { host })`, `guardStatus()`
- `doctor(opts)`
- `catalog`: the [item catalog](catalog.md). Only reviewed items are answered, nothing is run, each
  answer is the caller's own copy, and every function is async. Only `install` writes into a project
  or an account.
  - `detect({ cwd })`: `{ stack: [{ tag, score, evidence }], field: [{ tag, score,
    confirmed }], monorepo, host }`, with the user's profile applied. No process is started.
  - `recommend({ cwd })`: `{ schema: 1, catalogVersion, treeSha, facts, bundles: [{ id,
    score, reason, members: [{ id, kind, delivery, why, optional }] }], items: [{ id,
    category, kind, delivery, reason }], listingCost }`; at most 3 bundles and 12 items. A
    member that is only added on demand also has `on_demand: true`.
  - `bundles()`: the reviewed bundles as written (`id`, `title`, `summary`, `form`, `fit`,
    `detect`, `members`, `budget`, `tier`, `status`, `version`, `schema`).
  - `search({ query, kind, category, stack, field, include, limit, cwd })`: `{ status,
    total, cards, facets }`, as [`catalog find`](catalog.md#search) ranks. `cwd` lets facts
    already detected there lift.
  - `list({ category, include })`: the item rows (`id`, `kind`, `title`, `summary`,
    `category`, `sub`, `tier`, `status`, `version`, `delivery`, `tags`, `siblings`).

  - `plan({ cwd, ids, bundle, scope, host, as, listed, withOptional, allowExperimental })`:
    `{ schema: 1, scope, host, actions: [{ id, as, kind, version, form, listed, files }], skips,
    manual, optional, onDemand, refusals, listed, lines }`, what an install would write. Writes
    nothing. `onDemand` holds the bundle's members that it leaves out.
  - `status({ cwd })`: `{ installs: [{ id, as, kind, scope, host, version, latest, state, status,
    pinned, listed, path, pending, to, edited }] }`; a copy made by
    `catalog adapt` also has `adapted` (`<id>@<version>`).
  - `install(same as plan)`: [installs](catalog.md#install-update-and-uninstall) and returns
    `{ installed, skips, manual }`. It passes the same gate as the command: only the user's own
    terminal, else it rejects with code `CATALOG_REFUSED` and the command to type, and nothing
    changes. A refused plan rejects the same way.

  `detect`, `recommend`, `plan`, `status` and `install` need `cwd`. For a project ad already knows
  `detect` and `recommend` keep the facts as a cache under `root`; reads write nothing into the project. Data missing or damaged rejects
  with a `CatalogDataError`, a query too long with a `SearchInputError`.

Without a SQLite driver the list readers (`store.sessions.list`, `learnings.list`,
`skills.failures`, `proposals.list`) return `[]`, `proposals.record` returns null and
`user.representation` returns null ("" as markdown); they never throw for that.

A store written by a newer version (its schema version above this one's) is never
opened, migrated or written: `store.open()`, `record()` and `recall()` reject with a
`StoreNewerError` whose `code` is `"AD_STORE_NEWER"` (`version`: the store's, `expected`:
this version's). Update the package to use the store. Hooks still exit 0 and keep
captures in the project's journal, and the MCP record tools save to that journal
instead of failing; the newer version adds them.

## agent-daemon-memory/text

Pure helpers for a host's own half of session start and its hook dispatcher. It imports no
store, driver or hook code (about 17-20 ms to import in a fresh process, Linux):
`estimateTokens(text)`, `BRIEF_BUDGET`, `UNTRUSTED_LINE`, `neutralizeText(text, { maxChars
})`, `neutralizeMemoryFile(text)`, `stripPrivate(text)`, `safeNoteText(text, { maxChars })`,
`stripManaged(text)`, `hasManaged(text)`, `readManagedBlock(text, { start, end })`,
`replaceManagedBlock(existing, block, { start, end })` (markers default to
`MANAGED_START` / `MANAGED_END`, ad init's), `withoutLessons(text)`, `listMemoryFiles(dir)`
(activeContext.md, MEMORY.md, then the other .md files sorted), `memoryFolder(cwd)` (async,
no side effects), `HOST_IDS`, `hostId(name)`. ad's prompt-submit capture
(`user-prompt-extract`) is a step of the `prompt.submit` route, so `dispatchHook` runs it.
`stripManaged` and `hasManaged` also cover the [project setup block](install.md#set-up-a-project)
(`agent-daemon-memory:start|end`, markers at the start of a line), so importers and rule counts skip it.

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
- `closeHooks()` closes the store handle that in-process `dispatchHook` calls share, so
  the store's files can be deleted (Windows keeps an open file busy); the next call opens
  it again. It waits for every `dispatchHook` call made before it and for an open in
  progress. Call it after your last `dispatchHook`, never from inside a hook, and not
  between calls (reopening costs time). A detached job a hook started runs in its own
  process and may still write in the root.
- `launcherServes({ host, event, toolName, step, home, env, cwd })`: true when a live
  launcher entry in Claude Code's settings (the user's `settings.json` under
  `CLAUDE_CONFIG_DIR` or `~/.claude`, and the project's `.claude/settings.json` and
  `settings.local.json` under `cwd`) serves `event` (a dispatcher event such as
  `tool.before`, or a host event such as `PreToolUse`) for `toolName`. The entry's matcher
  must take the tool (empty or `*`: every tool; `A|B`: those names; else a regular
  expression, taken as no match when it is longer than 200 characters or has a quantified
  group or a backreference; a tool name over 200 characters matches nothing); an entry
  with an `if` condition, a launcher whose file is gone or that has
  turned the host off, does not count; `step` also requires that the entry runs that
  step. Only `host: "claude-code"` is read (any other host: false). It reads files only,
  never throws, and loads nothing beyond `./hooks` itself (about 10-25 ms to import).
- `runHook(event, input, { root, home, env, host, plugin })` runs the hook dispatcher
  in a child process the way a host does and resolves `{ code, output, raw }`.
- `runCli(argv, { root, home, env, commandName, appId, memory, cwd, out })` runs a CLI command in this
  process and resolves `{ code, lines }`. Its gates read the real terminal and
  `process.env` (above). `commandName` is how help, usage and notices
  name the commands (ad passes `"ad memory"`); the default is the package's pinned npx
  command (`npx -y agent-daemon-memory@<version>`). `out` gets each line as it is
  printed: a function gets the line, a writable (anything with `write`) gets the line and
  a newline; the default is `process.stdout`, `null` prints nothing. `appId: "ad"` (or
  `memory`, a `createMemory()` of appId `"ad"`, which also gives `root`) makes every notice
  name ad's own commands (`ad rules …`, `ad safety …`, `ad memory held …`; help defaults to
  `ad memory`); like `createMemory`'s, it is a label for text, never a pass through a gate.
  `cwd` is the project folder the command runs for (default `process.cwd()`); the process's
  own working folder is never changed, so concurrent calls for different folders are safe.
  The verbs that read notes open the process's store (`AD_ROOT` or `HOME` of
  `process.env`), as the CLI does. Besides the install
  and review commands, the verbs include `held [accept|release|drop <id>] [--all-projects]
  [--json]`, `assign <table>:<id> --project <folder>` / `assign --list` and `consolidate
  [--all-projects] [--dry-run] [--apply-merges] [--apply-stale]`, which behave as
  `ad memory held|assign|consolidate` (accepting, assigning and applying only in the
  user's own terminal).
- `startServer({ root, home, env, cwd, project, host })` starts the MCP server over
  stdio and returns `{ pid, request(method, params), notify(method, params), stop() }`.
- `runServer({ appId, root, home, env, project, host, args })` serves MCP over this
  process's own stdin/stdout (a host's server entry, such as ad's shim); once per process
  (again only after a failed start). Its `appId` is the only one: any `--app` already in
  `process.argv` or `args` is dropped.
  `root` and `home` set `AD_ROOT`, `HOME` and `USERPROFILE` of `process.env`. `SERVER_PATH`
  run as a script takes `--app ad` for the same. With appId `"ad"` the record tools' replies
  name `ad review` and ad's paths are protected; like everywhere, appId is a label for names
  and paths, never a pass through a gate.

## Versioning

`API_VERSION` is 3. Any change to an exported name or arity bumps it;
`test/api-contract.test.mjs` holds the snapshot and fails until both change together.
`test/catalog-api-contract.test.mjs` also pins the keys of `catalog`'s answers.

### What changed from v2

- v3 adds `catalog` (read functions and the gated `install`) to `createMemory()`. Nothing was removed or
  renamed.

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
- Still v2 (additive): the list readers, `proposals`, `review.remember`, the
  representation options, `launcherServes` and `closeHooks`.
- Still v2 (additive, V8): `./text`, `rules.switch`, `review.terminalProof`,
  `review.interactive`'s `offerSafety`/`afterRules`, `learnings.forget`, `ingest.run`'s
  `logReason`, `install.adoptLauncher`/`restoreFailOpen`, portability's `to`/`from` forms.
- Still v2 (additive): `recall.brief`, `review.held`/`heldCount`, `projects.migrateReport`/
  `migrate`, `install.ledger`, `learnings.list({ all })` and its list scopes, row fields,
  `since` and `excludeQuarantinedPending`, `store.sessions.list`'s `edits`,
  `routeAdvice.followedSessions`, the gated `proposals.resolve`, the decision `onSkillProposal` may
  return, `adoptLegacy`'s session-start split, launcher check and dry-run `hooks`, and
  `runCli`'s `appId`, `memory` and `cwd`, `./mcp`'s `runServer` and `SERVER_PATH`'s `--app`.
- Host settings: a dispatcher entry that carries `--ad-only` is ad's own; this package's
  setup and repair never remove, rewrite or take it over.
