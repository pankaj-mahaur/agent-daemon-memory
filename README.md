# agent-daemon-memory

Local memory for your coding agents.

- One MCP server brings back the lessons and corrections from past sessions in the same project.
- Hooks capture your corrections as you type them, and the next session starts with them. Nothing to approve.
- Optional rules add a note for the agent on, or stop, a command or file write you named.
- One command sets it up in each agent you have, shows what it will change and asks first; `uninstall` takes it back out.
- Memory stays on your computer in SQLite (`~/.agent-daemon/episodic.db`). No account; the memory server sends nothing anywhere.

## What you get

- **Memory.** Lessons and corrections from earlier sessions come back in the same project, and what
  was sent is always visible. Everything stays on your computer. [Recall](docs/recall.md),
  [review](docs/review.md).
- **Work modes.** Say how the agent should work on a task: read-only, one part at a time, non-stop. A mode is
  guidance; none makes the agent wait for you. [Work modes](#work-modes).
- **Verify.** The agent picks the checks that fit a change, runs the project's own tests, and reports the
  command, the exit code and the counts before it says "done". It flags tests that were skipped or
  loosened, and it never deploys or touches production. [Verification](docs/verification.md).
- **Flows.** Typed workflow presets for bigger jobs: `/flow:build`, `/flow:fix`, `/flow:critique`,
  `/flow:iterate`, `/flow:parallel` and `/flow:project`. They work in a workspace of their own, review the
  result, and apply it to your tree when the checks pass, with an undo point first (`/flow:critique` only
  reviews). A preset you typed runs to its end without a question and lists the choices it made. Each starts in
  the stricter of its own default and your work mode. Flows needs the memory plugin. [How presets use modes](#work-modes).
- **Catalog.** Reviewed procedures, templates, agents and checklists the agent can look up (`catalog_search`) and use at once.
  On in the Claude Code plugin; elsewhere `install --catalog` adds it. [The catalog's tools](docs/install.md#the-catalogs-tools-optional).
- **Session-end learning.** Type the wrap-up command and one pass turns the session into notes this project uses
  at once, and drafts (a skill, a doc edit, a test gap) that change nothing until you apply them. Forgot it? Claude can do it in the next
  session, without a question. [Session-end learning](docs/session-end.md).
- **A delete block.** An agent's call that would delete, move away or empty `~/.claude` or the memory
  folder is stopped; the agent goes on with the rest. `protect off` in your own terminal switches it off.
  [The delete block](docs/rules.md#the-delete-block).

## Start here

```sh
npx agent-daemon-memory install        # set up memory in the agents you have
npx agent-daemon-memory doctor         # check that it works
```

Then, in Claude Code:

```
/plugin marketplace add pankaj-mahaur/agent-daemon-memory
/plugin install agent-daemon-memory@agent-daemon
/plugin install flow@agent-daemon
/agent-daemon-memory:mode part-by-part      # one part at a time: build, test, review, go on
/agent-daemon-memory:verify-run             # run the checks that fit your change
/flow:build <task>                          # plan, build, review and apply, with an undo point
```

## Requirements

- Node 22.16 or newer (`node --version`). No native build.
- Run the installer in your own terminal, not in the agent's shell (it refuses there).

## Quick start

### `claude-code`

With the plugin (it brings the memory server and the hooks, so `install` adds no
server of its own for Claude Code: one route per host):

```sh
npx agent-daemon-memory install --host claude-code
```

Then, inside Claude Code, add the plugin from this repository (it is the
marketplace) and run `npx agent-daemon-memory setup` once more:

```
/plugin marketplace add pankaj-mahaur/agent-daemon-memory
/plugin install agent-daemon-memory@agent-daemon
```

Without the plugin (setup writes the hooks into your `settings.json` itself):

```sh
npx agent-daemon-memory install --host claude-code --no-plugin
```

Restart the host. `$CLAUDE_CONFIG_DIR` is used when it is set.

With the plugin, Claude Code (2.1.285 or later) has `memory_search`, `handoff_get` and `catalog_search` from the start of each
session, and loads the other tools when it needs them. A new session also gets [a few lines](docs/packs.md#the-guide-at-session-start)
on what is there: how many notes, which checks, which skills. And when Claude opens, changes or deletes a file that a saved note names,
[that note comes with the call](docs/packs.md#notes-about-a-file). Four switches:

```sh
npx agent-daemon-memory packs config guide.tools=off      # load those three on request too
npx agent-daemon-memory packs config catalog.serve=off    # no catalog tools in the plugin
npx agent-daemon-memory packs config guide.inject=off     # no such lines
npx agent-daemon-memory packs config guide.files=off      # no notes when a file is touched
npx agent-daemon-memory packs config guide.moments=off    # no line about a fitting procedure or the project's checks
```

### `codex`

```sh
npx agent-daemon-memory install --host codex
```

`install` runs `setup`, which adds the hooks to `~/.codex/hooks.json` (or
`$CODEX_HOME`). Codex runs a new hook only once you trust it: open Codex and run
`/hooks` once. Restart Codex.

### `cursor`, `vscode`, `gemini`

`npx agent-daemon-memory install --host cursor` (or `vscode`, `gemini`) adds the
server only; capture works through the record tools. See [docs/hosts.md](docs/hosts.md).

Without `--host`, `install` sets up every host it finds. `--dry-run` shows the
plan and changes nothing.

## Per-OS notes

- **Linux, macOS:** nothing extra. Install writes one absolute Node path into
  every MCP entry and hook, preferring a system Node or a shim over a version
  manager's versioned path.
- **Windows:** use PowerShell or Windows Terminal. In Git Bash (mintty) node sees
  no terminal, so `setup` stops: run it through `winpty`, or from PowerShell.
  Only `node.exe` counts as a Node. More:
  [docs/install.md#windows-notes](docs/install.md#windows-notes).
- **Omarchy, mise, nvm and other version managers:** see
  [docs/install.md#omarchy-mise-and-other-version-managers](docs/install.md#omarchy-mise-and-other-version-managers).
  In short: have a system Node or a shim (pacman `nodejs`, mise/asdf shims) so
  install avoids a versioned path, and run `install` from the same account
  launcher (`CLAUDE_CONFIG_DIR`/`CODEX_HOME`) you start the host with.

## Check that it works

```sh
npx agent-daemon-memory doctor     # each host's entry, the hooks, Codex trust; ends with a Readiness section
npx agent-daemon-memory report     # week by week: what it captured, what nobody reviewed, what it recalled
npx agent-daemon-memory status     # what is installed where
```

## Update and uninstall

```sh
npx agent-daemon-memory update       # brings what is set up to this version; you can ask your agent to run it
npx agent-daemon-memory uninstall         # --host <id> for one host; memory data stays
npx agent-daemon-memory uninstall --purge-data   # also deletes the memory database (one y/N)
```

`uninstall` removes exactly what `install` and `setup` added, keeps what you
changed, and lists both.

## Work modes

A work mode says how the agent works on the current task. The default is `auto`: the agent
picks the fitting way of working and keeps going between parts without waiting for you to
say "continue".

| Mode | The agent |
|---|---|
| `auto` | picks per task, keeps going between parts (default) |
| `read-only` | reads and reports; no file edits, no git writes |
| `part-by-part` | one part at a time (build, test, review), reports N of M, moves on by itself |
| `nonstop` | keeps going to the end, takes its own pick on matters of taste and notes it |
| `loop` | repeats the work under a stated stop condition and budget |
| `parallel` | after the plan, splits independent parts across subagents and checks each |
| `commit-each` | notes that you asked for a commit at each milestone in this task; never pushes |
| `ship` | notes that you asked to push (deploy only if you said deploy or live) in this task |

- **Choose one:** `/agent-daemon-memory:mode <name>` (or `/mode <name>` when nothing else
  owns that name) in Claude Code, `$agent-daemon-memory-mode <name>` in Codex. The
  `memory_mode` tool (an agent's call) can only narrow the work: it adds `read-only`
  or `part-by-part`, and never replaces or clears a mode you set. Several at once: `/agent-daemon-memory:mode part-by-part commit-each`.
  No name shows the current mode; `off` goes back to `auto`.
- **Or just say it:** the prompt hook notices phrases in your own typed words ("one by one",
  "keep going", "use sub agents", "commit after each") and sets the mode for this session.
  No phrase ever sets `read-only`: "just check this" is about one task, so you type that mode. The built-in phrases are plain English. Your own phrasings
  (another language, a shorthand) go in `~/.agent-daemon/work-mode-phrases.json`, which you
  edit: `{ "part-by-part": ["bit by bit"] }` (mode names as keys, a list of phrases each).
  Generated and injected prompts never set one. A mode you chose wins over one it noticed,
  and a noticed mode is only a suggestion to presets: they act on a mode you set. The
  agent says in one line when the mode changes.
- **Combining:** `read-only` can't combine with a mode that writes (read-only is kept).
- **Per session:** a mode lasts for the session (a small file under `~/.agent-daemon/state/`);
  a new session starts at `auto`.
- **Guidance, not a gate:** a mode is one line in the agent's context. No mode asks, blocks a tool call
  or waits for you, `read-only` included. A saved mode this version doesn't know (`plan-only`, `guided`
  and `step-through` of older versions) and a record it can't read count as `auto`.
- **Together:** `part-by-part` + `commit-each` is the big-build rhythm: build, test and review one
  part, then name one commit for it (files staged by name, never pushed).
- **Presets read it.** Each flows preset has a default mode (`/flow:critique` is `read-only`,
  `/flow:iterate` is a `loop`, `/flow:project` is `part-by-part`, and so on) and runs in the stricter
  of that default and the mode you set. It acts only on a mode you set with your own
  command; a mode the agent set through the `memory_mode` tool counts only when it holds
  the agent back more (`read-only` or `part-by-part`, never `commit-each`, `ship` or `nonstop`), and a
  mode noticed in your prompt is shown as a suggestion and not applied. The first line of
  every run says the active mode and where it came from. A one-word override,
  `mode:<name>` as the first word of the arguments, applies to that run only: it is never
  saved, it can only make the run stricter, and `commit-each`, `ship` and `nonstop` are
  refused (an argument can't say you asked to commit, push or never wait).
- **Which session.** A preset reads its own session's mode when the host gives it the
  session id. Without one, the `memory_mode` tool and the fallback read the newest session
  in the folder, which with two sessions open in one folder can be the other one: set the
  mode in the session you mean. The tool refuses a write from a session that isn't the
  folder's current one when it knows its own id.
- **No mode grants anything.** No mode is permission to commit, push, deploy, delete or
  spend: `commit-each` and `ship` only record that you said so in this task, the agent still
  names each such action, and every rule and the delete block still apply.

## Privacy

- Everything is in local SQLite under `~/.agent-daemon/`. The memory server makes
  no network calls; notes shown to an agent go wherever that agent sends its context.
- Captured notes are used in their own project at once; one an agent wrote is tagged
  unreviewed. `npx agent-daemon-memory review`, in your own terminal, is the optional clean-up list. More: [docs/review.md](docs/review.md), [docs/security.md](docs/security.md).

## Troubleshooting

1. **`setup` says it needs a terminal (exit 2).** You ran it from a script, a pipe,
   an agent, or Git Bash: run `npx agent-daemon-memory setup` in PowerShell,
   Windows Terminal or a normal terminal.
2. **Codex hooks don't run.** `doctor` shows `hooks.trust` not trusted: open Codex,
   run `/hooks`, trust the agent-daemon-memory entries.
3. **`doctor` shows `node.versioned`, `command.versioned`, `command.missing` or
   `command.foreign`.** An entry points at a Node that an upgrade will remove, or
   at a binary that isn't here: install a system Node or a shim, then run
   `npx agent-daemon-memory repair` (each row prints its fix).
4. **The host started from the desktop finds no memory, but from a terminal it
   works.** The desktop session may have a shorter `PATH` or another account's
   config dir: see [Omarchy, mise and other version managers](docs/install.md#omarchy-mise-and-other-version-managers).
5. **The installer refused a config.** It leaves the file unchanged and prints the
   snippet to add yourself (the file doesn't parse, an entry you edited, a
   read-only file). See [docs/install.md](docs/install.md#what-it-never-does).

## Commands

| Command | What it does |
|---|---|
| `install [--host <id>] [--yes] [--dry-run] [--capture auto\|hooks\|tools] [--no-plugin] [--no-setup]` | add the server to the hosts it finds (backup first), then run `setup` |
| `setup [--host claude-code\|codex] [--no-plugin] [--allow-wrapup] [--dry-run]` | add the memory hooks to Codex, and to Claude Code with the plugin or `--no-plugin` (in your own terminal); `--allow-wrapup` also lets a wrap-up you ask for in your own words call its two tools without asking ([session-end](docs/session-end.md)) |
| `doctor [--json]` | check each host's entry and talk to the server the way the host does; in Codex, whether you trusted the hooks; a Readiness section per host says what works there and what's left to do |
| `accept --host claude-code\|codex [--surface cli\|desktop\|vscode] [--recall passed\|failed] [--out <file>]` | for beta testers: check the activation path on your host and write one acceptance record (JSON) to attach to a [beta acceptance issue](https://github.com/pankaj-mahaur/Agent-Daemon/issues/new?template=beta-acceptance.yml); it never changes your memory |
| `repair [--host <id>]` | put back an entry the installer owns |
| `status [--json]` | what is installed where |
| `uninstall [--host <id>] [--purge-data]` | remove exactly what it and `setup` added, keep what you changed, and list both; memory data stays unless you ask |
| `review [--list \| --plain \| --accept-all [--with-agent] \| --proposals]` | an optional clean-up list of what was saved (run it yourself, in a terminal) |
| `remember <text>` · `forget <n>` · `restore <n>` | save, remove or bring back a note (accepted or removed at once only in your own terminal) |
| `learnings list\|show <n>\|edit <n>\|forget <n>\|export\|import <file>` | your learnings: where each came from, edit or forget one (in your own terminal), move them between machines |
| `config review [strict\|auto]` | `strict`: a note is used only after you accept it; `auto` (the default): at once |
| `rules list [--json]` | the rules that note or stop a command or file write; `rules --help` in your own terminal for the rest |
| `safety [on\|off\|status]` | a starter safety policy, off by default: a note to the agent on four kinds of catastrophic commands |
| `view [--all-projects]` | write a read-only HTML page of your learnings, rules and weekly numbers |
| `report [--days 30] [--weeks 4] [--all-projects] [--json] [--share]` | is memory working here: week by week, what it captured, what nobody reviewed, what it recalled, how often a rule asked or stopped |
| `mistakes [--save]` | the corrections you keep typing (read-only, offline); `--save` saves them as notes |
| `packs status\|off\|config [<key>=<value>]` | the packs' switches: every switch with its default and how to turn it off, whether the stored records verify, whether the session-start lines can show; `off` and a looser value need your own terminal. [Details](docs/packs.md) |


## Verification

The agent proves its changes with tests that can fail, and reports the evidence
(command, exit code, counts). Type `/agent-daemon-memory:verify-run` in Claude Code
to check the current diff, `/agent-daemon-memory:verify-plan` to see which checks fit
(runs nothing), `/agent-daemon-memory:verify-trust` to check that the diff's tests can
be trusted, `/agent-daemon-memory:verify-report` to see the last summary. The `verify-change`
skill routes the agent to the right checks and follows your work mode. Details: [verification](docs/verification.md) · [coverage](docs/COVERAGE.md).

## Docs

[Start here](docs/README.md) · [install](docs/install.md) · [hosts](docs/hosts.md) ·
[support matrix](docs/support-matrix.md) · [review](docs/review.md) · [packs](docs/packs.md) ·
[rules](docs/rules.md) · [FAQ](docs/faq.md) · [known limits](docs/known-limits.md)

Part of [agent-daemon](https://github.com/pankaj-mahaur/Agent-Daemon).

## This repository

This repository is the source of the `agent-daemon-memory` npm package. It moved
here from [Agent-Daemon](https://github.com/pankaj-mahaur/Agent-Daemon), with its
history.

| Path | What it holds |
|---|---|
| `src/`, `bin/` | the memory product's code (the package's import closure) |
| `package/` | the published package's template (`package.json`, README, listing copy); `npm run build` writes `package/dist/` |
| `scripts/` | build, release and copy-check scripts |
| `test/`, `testkit/` | the test suite (`npm test`, Node 22.16+) |
| `docs/` | the product docs: [start here](docs/README.md) |

```sh
npm ci
npm test
npm run build
```
