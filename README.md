# agent-daemon-memory

Local memory for your coding agents.

- One MCP server brings back the lessons and corrections from past sessions in the same project.
- Hooks capture your corrections as you type them; they wait for your review before an agent sees them at session start.
- Optional rules ask before, or stop, a command or file write you named.
- One command sets it up in each agent you have, shows what it will change and asks first; `uninstall` takes it back out.
- Memory stays on your computer in SQLite (`~/.agent-daemon/episodic.db`). No account; the memory server sends nothing anywhere.

## Requirements

- Node 22.16 or newer (`node --version`). No native build.
- Run the installer in your own terminal, not in the agent's shell (it refuses there).

## Quick start

### `claude-code`

With the plugin (it brings the memory server and the hooks, so `install` adds no
server of its own for Claude Code: one route per host):

```sh
npx agent-daemon-memory@beta install --host claude-code
```

Then, inside Claude Code, add the plugin from this repository (it is the
marketplace) and run `npx agent-daemon-memory@beta setup` once more:

```
/plugin marketplace add pankaj-mahaur/agent-daemon-memory
/plugin install agent-daemon-memory@agent-daemon
```

Without the plugin (setup writes the hooks into your `settings.json` itself):

```sh
npx agent-daemon-memory@beta install --host claude-code --no-plugin
```

Restart the host. `$CLAUDE_CONFIG_DIR` is used when it is set.

### `codex`

```sh
npx agent-daemon-memory@beta install --host codex
```

`install` runs `setup`, which adds the hooks to `~/.codex/hooks.json` (or
`$CODEX_HOME`). Codex runs a new hook only once you trust it: open Codex and run
`/hooks` once. Restart Codex.

### `cursor`, `vscode`, `gemini`

`npx agent-daemon-memory@beta install --host cursor` (or `vscode`, `gemini`) adds the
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
npx agent-daemon-memory@beta doctor     # each host's entry, the hooks, Codex trust; ends with a Readiness section
npx agent-daemon-memory@beta report     # week by week: what it captured, what waits, what it recalled
npx agent-daemon-memory@beta status     # what is installed where
```

## Update and uninstall

```sh
npx agent-daemon-memory@beta install      # updates the copy the hosts start
npx agent-daemon-memory@beta uninstall         # --host <id> for one host; memory data stays
npx agent-daemon-memory@beta uninstall --purge-data   # also deletes the memory database (asks you to type it)
```

`uninstall` removes exactly what `install` and `setup` added, keeps what you
changed, and lists both.

## Privacy

- Everything is in local SQLite under `~/.agent-daemon/`. The memory server makes
  no network calls; notes shown to an agent go wherever that agent sends its context.
- Captured notes wait for your review (`npx agent-daemon-memory@beta review`, in your
  own terminal). Until then an agent sees them only when it searches, marked
  unreviewed. More: [docs/review.md](docs/review.md), [docs/security.md](docs/security.md).

## Troubleshooting

1. **`setup` says it needs a terminal (exit 2).** You ran it from a script, a pipe,
   an agent, or Git Bash: run `npx agent-daemon-memory@beta setup` in PowerShell,
   Windows Terminal or a normal terminal.
2. **Codex hooks don't run.** `doctor` shows `hooks.trust` not trusted: open Codex,
   run `/hooks`, trust the agent-daemon-memory entries.
3. **`doctor` shows `node.versioned`, `command.versioned`, `command.missing` or
   `command.foreign`.** An entry points at a Node that an upgrade will remove, or
   at a binary that isn't here: install a system Node or a shim, then run
   `npx agent-daemon-memory@beta repair` (each row prints its fix).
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
| `setup [--host claude-code\|codex] [--no-plugin] [--dry-run]` | add the memory hooks to Codex, and to Claude Code with the plugin or `--no-plugin` (in your own terminal) |
| `doctor [--json]` | check each host's entry and talk to the server the way the host does; in Codex, whether you trusted the hooks; a Readiness section per host says what works there and what's left to do |
| `accept --host claude-code\|codex [--surface cli\|desktop\|vscode] [--recall passed\|failed] [--out <file>]` | for beta testers: check the activation path on your host and write one acceptance record (JSON) to attach to a [beta acceptance issue](https://github.com/pankaj-mahaur/Agent-Daemon/issues/new?template=beta-acceptance.yml); it never changes your memory |
| `repair [--host <id>]` | put back an entry the installer owns |
| `status [--json]` | what is installed where |
| `uninstall [--host <id>] [--purge-data]` | remove exactly what it and `setup` added, keep what you changed, and list both; memory data stays unless you ask |
| `review [--list \| --plain \| --accept-all [--with-agent] \| --proposals]` | decide what waits for review in a checklist (run it yourself, in a terminal) |
| `remember <text>` · `forget <n>` · `restore <n>` | save, remove or bring back a note (accepted or removed at once only in your own terminal) |
| `learnings list\|show <n>\|edit <n>\|forget <n>\|export\|import <file>` | your learnings: where each came from, edit or forget one (in your own terminal), move them between machines |
| `config review [strict\|auto]` | every note waits for review, or a typed correction applies at once where a host can prove it |
| `rules list [--json]` | the rules that ask before or stop a command or file write; `rules --help` in your own terminal for the rest |
| `safety [on\|status]` | a starter safety policy, off by default: ask before four kinds of catastrophic commands |
| `view [--all-projects]` | write a read-only HTML page of your learnings, rules and weekly numbers |
| `report [--days 30] [--weeks 4] [--all-projects] [--json] [--share]` | is memory working here: week by week, what it captured, what waits, what it recalled, how often a rule asked or stopped |
| `mistakes [--save]` | the corrections you keep typing (read-only, offline); `--save` puts them up for review |


## Verification

The agent proves its changes with tests that can fail, and reports the evidence
(command, exit code, counts). Type `/agent-daemon-memory:verify-run` in Claude Code
to check the current diff, `/agent-daemon-memory:verify-report` to see the last
summary. Details: [verification](docs/verification.md) · [coverage](docs/COVERAGE.md).

## Docs

[Start here](docs/README.md) · [install](docs/install.md) · [hosts](docs/hosts.md) ·
[support matrix](docs/support-matrix.md) · [review](docs/review.md) ·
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
