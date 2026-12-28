# Rules

A correction you accepted can do more than come back as a note. If it names a
command or a file, you can make it a rule: when the agent is about to repeat the
mistake, the check before each tool call adds a note for the agent, or stops the
call if you chose that. A rule never asks and never waits for you.

A rule you make adds a note for the agent, or stops the call; other corrections are
recalled and counted.

## What a rule is

A rule belongs to one accepted learning and holds one pattern:

- **a command**: a program and, optionally, its subcommands or flags. `use pnpm, not
  npm` becomes `npm install|i|ci|add`: it matches `npm install`, not `npx`. The
  matcher sees through chains, nested shells, wrappers, quoting and Windows
  spellings, and ignores text that only mentions a command.
- **a file pattern**: `write src/gen/**` matches an edit or a write to those files.

A git rule can name branches: `git push on main` matches a push to `main` (named,
as `HEAD:main`, or through the branch's upstream), while a push from a feature
branch passes. Commit, merge, rebase and reset look at the branch you are on;
`git rebase <upstream> <branch>` is judged by `<branch>`. When the branch can't be
told (in Codex it never can), the rule applies.

Each rule either **notes** (the default) or **stops** (`--block`), in **this
project** (the default) or in **all projects**. A project's rules also apply in
its git worktrees and in the folders where `ad sp` workers run.

## Making a rule

`rules add <learning>` in your own terminal makes a rule from an accepted learning.
ad reads the pattern from the learning's words, or takes yours with `--pattern`.
Nothing else makes one: `review` offers no rules, and a note the agent wrote never
becomes a rule by itself.

## The rules commands

Run them as `npx agent-daemon-memory rules …` or `ad rules …`.

| Command | What it does | Where |
|---|---|---|
| `rules list [--json]` | Every rule: notes or stops, where it applies, its pattern and reason, a pause, when it last noted or stopped, and a rule whose learning is gone | anywhere |
| `rules add <learning> [--pattern "…"] [--all-projects] [--block]` | Makes a rule from an accepted learning. Without `--pattern`, ad reads the pattern from the learning's words | your own terminal |
| `rules rm <id>` | Removes a rule | your own terminal |
| `rules pause [--all] [--for 30m\|1h\|2d \| --until-resume]` | Pauses this project's rules, or every rule with `--all`. One hour by default, up to 30 days | your own terminal |
| `rules resume [--all]` | Ends a pause | your own terminal |
| `rules allow-once <rule> [<call-id>] [--pick N] [--minutes N]` | Lets one stopped call through, once | your own terminal |
| `protect off` | Turns the [delete block](#the-delete-block) off | your own terminal |
| `protect on` · `protect status` | Turns it on again; shows whether it is on | anywhere |

Each command just runs: no dialog and no code to type. The one question a command may
ask is a plain y/N, and `--yes` answers it. From the agent's shell only `rules list`
runs; the others change nothing, say in one line that they are yours, and tell the
agent to carry on.

A learning that has a rule keeps it until you say otherwise. When you forget,
delete, archive or reject such a learning (in review or with `forget`), ad shows
"also removes rule N" and asks y/N. On a no the rule stays, and `rules list` and
`doctor` mark its learning as gone.

## Note or stop, per host

| | A note rule | A stop rule |
|---|---|---|
| Claude Code, every permission mode | the call runs; the agent reads the note, you see a line | stops the call |
| Codex | the call runs; you see a line (its hook has no way to pass the agent a note) | stops the call, with the reason |

A rule from an older version that was set to ask is a note now. A stopped call tells
the agent why and to go on with the rest of the work, and shows you the line to allow
it once.

## Allow once

When a rule stopped a call you want, run the `rules allow-once` line the message
shows, in your own terminal. It names the rule and the call. ad shows the call, and the
agent may then run that exact call once in the next 5
minutes (`--minutes`, 1 to 30). The call is bound by a hash: a different command,
a different file or a second run is checked again. If ad can't tell which call you
mean, it lists the recent ones to `--pick`.

## Pause and resume

`rules pause` pauses this project's rules; `rules pause --all` pauses every rule,
your starter safety policy included. A pause lasts one hour unless you give
`--for` or `--until-resume`. When it ends, the rules apply again at once: nothing
has to switch them back on. `rules resume` ends it early.
The delete block has its own switch (below).

## The delete block

Whatever your rules are, even with none, one check stops an agent's call (a deny, never
a question): one that would delete, move away or empty

- `~/.claude`: the folder or one above it, `settings*.json`, `CLAUDE.md`, or the whole
  `projects` or `skills` folder; and `~/.claude.json`;
- `~/.agent-daemon`, the memory folder: the folder, its database, its keys.

(`CLAUDE_CONFIG_DIR` and `AD_ROOT` add the folders they name.) One project inside
`projects/`, one skill, a cache folder and every ordinary edit of the settings pass.
The agent is told to leave the target in place and to carry on.

It reads `rm`, `rmdir`, `unlink`, `mv`, `find -delete`, `truncate`, an empty `>`,
PowerShell's `Remove-Item` and its like, `git clean`, `rsync --delete`, a delete in
`python -c` or `node -e`, and the file tools that delete, move or write an empty file;
through `sh -c`, wrappers, a `cd` before the delete, `~`, `$HOME`, globs, links and
simple variables. What it can't read runs: a script file, a path built at run time. It
is a guard against accidents, not a sandbox. Nothing else about ad's own files or your
hosts' settings is checked.

`protect off` in your own terminal switches it off, `protect on` switches it on again,
and `protect status` shows which it is. The state is one small file,
`~/.agent-daemon/memory/delete-block.json`; a missing or unreadable one means on. The
switch of the older self-protection is not read any more.

A plugin-only install (no `setup`) has the block too: the plugin's own PreToolUse entry
runs it, and stands aside when setup's entry is there. Codex on Windows runs no check at
all until your first rule (see below).

## If the check fails

ad's rules check fails open. When it crashes, runs out of time (5 seconds),
can't read the call, or can't read or trust your rules file, the tool call runs
as if the check weren't there. ad writes the failure to its hook log, and
`doctor` counts the failures of the last 24 hours (`Rules check mode`). While
you have rules, you also get a notice that the call ran unchecked (where the
check could still print one). The check stops a call only when it ran
and a stop rule or the delete block matched.

- With the starter policy's `.env` rule on, ad's `tool.before` entry in your user
  settings also covers the Read tool. When that rule goes, Read comes out again,
  and nothing else of yours changes. Taking it out needs your review in your own
  terminal: from the agent's shell, ad only ever adds it.
- Claude Code reads hooks at session start, so a change applies from your next
  session.
- Codex runs the tool when a hook fails, too.
- On Windows, Codex gets ad's rules check only with your first rule. Each tool
  call then waits 1–4 s for it, and it stays after your last rule.
- Version 3.2.0 made the entry fail closed while rules existed (`onFailure:
  "block"`, `timeout: 10`). The next setup, `repair` or `ad init` puts back the
  values it had before (usually `"continue"` and 5 seconds), with no review
  needed; a value you changed yourself since stays. Until then, `doctor`'s
  `rules.switch` row says to run `repair`.

Locked out by a 3.2.0 entry? See [troubleshooting #120](https://github.com/pankaj-mahaur/Agent-Daemon/blob/main/docs/troubleshooting.md#120-every-tool-call-is-blocked).

## What doctor and report show

`doctor` adds a row per rules check:

| Code | What it says |
|---|---|
| `rules.count` | How many rules, how many in force, and what is paused |
| `rules.store` | The rules file against the memory store, and rules whose learning is gone |
| `rules.sentinel` | The marker that says rules exist, so an unreadable rules file never reads as none |
| `rules.switch` | Whether the check fails open and covers Read as the rules ask, and whether a 3.2.0 fail-closed entry still waits for `repair` |
| `rules.guard` | The copy of the package the check runs, and whether its files match |
| `rules.codex-windows` | Codex on Windows: whether it has the rules check yet |
| `rules.codex-sandbox` | Codex's sandbox mode; with full access, rules see shell and patch calls only |
| `rules.limits` | What rules don't see |
| `rules.events` | The size of the log of noted and stopped calls |
| `deleteblock` | Whether the delete block is on |

`report` has a rules section: your rules (stop and note, and any whose learning is
gone), stoppable learnings against reminded ones, how often a rule noted or
stopped a call, allowed-once passes, deletes blocked, and a pause.

## Limits

How often the matcher matches a look-alike call, and misses a real repeat, on a
frozen test set, and how to run that check yourself: [rules evidence](rules-evidence.md).

File rules see edits made with the agent's file tools, not shell redirects; MCP
tools and nested agents with their own settings aren't checked.

- A rule matches what a call says, not what a script it runs does: a command
  hidden in a script, a variable or `eval` isn't seen.
- A push is judged by its arguments: a push that relies on git config
  (`push.default=matching`, `remote.<name>.push`) or a `GIT_DIR=` prefix may name
  no branch.
- The typed code stops a script that runs a lowering command blind in a terminal
  the agent opened; it doesn't stop a script that drives a terminal (a PTY) or
  reads the screen.
- Where Claude Code's settings put ad's check in a group shared with other
  handlers, the group keeps its own matcher, and doctor's "Read included" shows
  what ad asked for, not what the group kept.
- The check fails open: a call it can't check (it crashed, timed out, couldn't
  read the call, or couldn't read or trust your rules file) runs unchecked, so
  neither your rules nor the delete block apply to that one call. The hook log
  and `doctor` show it afterwards. Someone who can break the check or damage
  ad's rules file can therefore get calls through unchecked.

See also: [the starter safety policy](security.md#starter-safety-policy-off-by-default),
[capture, review and forget](review.md), [uninstall](install.md#doctor-repair-status-uninstall).
