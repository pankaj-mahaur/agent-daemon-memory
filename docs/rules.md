# Rules

A correction you accepted can do more than come back as a note. If it names a
command or a file, it can become a rule: the check before each tool call then asks
you, or stops the call, when the agent is about to repeat the mistake.

Command and file repeats are asked about or stopped where the host can; other
corrections are recalled and counted.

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

Each rule either **asks** (the default) or **stops** (`--block`), in **this
project** (the default) or in **all projects**. A project's rules also apply in
its git worktrees and in the folders where `ad sp` workers run.

## Getting a rule: review

After the checklist, `review` offers up to 3 accepted learnings that can become a
rule, one at a time:

```text
#12 "use pnpm, not npm"
  rule: npm install|i|ci|add  ·  asks in Claude Code, stops in Codex  ·  this project
  last 30 days here: would have stopped 14 commands, e.g. npm install lodash · npm ci
  r make it a rule · e edit · p all projects · b block instead of ask · n never · enter later
```

`r` adds it, `e` edits the pattern, `p` makes it apply in all projects, `b` makes
it stop instead of ask, and `n` declines it: it is offered again only if you
repeat the correction. `enter` keeps it for later: it comes back after 14 days,
and after two of those only `rules add` makes it a rule. `--accept-all` never
offers rules.

The "last 30 days here" line is a preview: with your consent (asked once, then
kept), review replays the proposed rule on this project's Claude Code and Codex
transcripts from the last 30 days, read on this computer, with nothing stored.
`config history-preview on|off` changes that.

## The rules commands

Run them as `npx agent-daemon-memory rules …` or `ad rules …`.

| Command | What it does | Where |
|---|---|---|
| `rules list [--json]` | Every rule: asks or stops, where it applies, its pattern and reason, a pause, when it last asked or stopped, and a rule whose learning is gone | anywhere |
| `rules add <learning> [--pattern "…"] [--all-projects] [--block]` | Makes a rule from an accepted learning. Without `--pattern`, ad reads the pattern from the learning's words | your own terminal |
| `rules rm <id>` | Removes a rule | your own terminal, with a typed code |
| `rules pause [--all] [--for 30m\|1h\|2d \| --until-resume]` | Pauses this project's rules, or every rule with `--all`. One hour by default, up to 30 days | your own terminal, with a typed code |
| `rules resume [--all]` | Ends a pause | your own terminal |
| `rules allow-once <rule> [<call-id>] [--pick N] [--minutes N]` | Lets one stopped call through, once | your own terminal, with a typed code |
| `protect off [--for 30m\|1h\|1d \| --until-resume]` | Turns [self-protection](#self-protection) off. One hour by default, up to 30 days | your own terminal, with a typed code |
| `protect on` · `protect status` | Turns it on again; shows whether it is on | anywhere |

From the agent's shell, only `rules list` runs; the others change nothing and say
that you decide in your own terminal.

A learning that has a rule keeps it until you say otherwise. When you forget,
delete, archive or reject such a learning (in review or with `forget`), ad shows
"also removes rule N" after the run and asks for the typed code. Without the
code the rule stays, and `rules list` and `doctor` mark its learning as gone.

## Ask or stop, per host

| | An ask rule | A stop rule |
|---|---|---|
| Claude Code | asks you | stops the call |
| Claude Code in bypass (`bypassPermissions`) or don't-ask (`dontAsk`) mode | stops the call | stops the call |
| Codex | stops the call, with the reason | stops the call, with the reason |

Codex can't ask, so both kinds stop there. A stopped call tells the agent why, and
shows you the line to allow it once.

## Allow once

When a rule stopped a call you want, run the `rules allow-once` line the message
shows, in your own terminal. It names the rule and the call. ad shows the call and
asks for the typed code; the agent may then run that exact call once in the next 5
minutes (`--minutes`, 1 to 30). The call is bound by a hash: a different command,
a different file or a second run is checked again. If ad can't tell which call you
mean, it lists the recent ones to `--pick`.

## Pause and resume

`rules pause` pauses this project's rules; `rules pause --all` pauses every rule,
your starter safety policy included. A pause lasts one hour unless you give
`--for` or `--until-resume`. When it ends, the rules apply again at once: nothing
has to switch them back on. `rules resume` ends it early. A pause never turns off
self-protection: that has its own switch (below).

To pause all three (your rules, the starter safety policy and self-protection),
run each in your own terminal:

```
rules pause --all --until-resume      # every rule
safety off                            # the starter safety policy (also paused by the line above, until you remove it here)
protect off --until-resume            # self-protection
```

Resume with `rules resume --all`, `safety on` and `protect on`. The switches are
separate: pausing the rules leaves self-protection on, and `protect off` leaves
the rules and the policy running.

## Self-protection

Whatever your rules are, even with none, the check stops or asks about calls that
would change ad itself:

- ad's commands that change what is remembered or enforced (accepting in
  review, removing or pausing a rule, allowing a call, turning the safety policy
  off, setup and uninstall), run from the agent's shell;
- the same commands run through a wrapper, another terminal, remote input or a
  nested agent;
- writes to ad's own state under `~/.agent-daemon` (its databases, the rules
  files, its hooks); a write to your profile there is asked about;
- edits to a host's own settings that would remove or change ad's hook;
- changes to the variables ad uses (`AD_TOOL_SHELL`, `AD_MEMORY_DB`);
- writes to the Windows folder;
- writes to startup and persistence files (shell profiles, autostart entries);
- programs built at run time that run one of ad's commands.
- a cd or write target with a glob, braces or `CDPATH` that can name ad's state, a link
  or mount that replaces ad's root or a folder above it, and a program not known to only
  read that names ad's state in inline code, a mount or a remote path (asked).
- a cd the check can't follow (`cd -`, `popd`, `pushd` with no folder, a glob or an
  expansion): every later relative name on the line is judged by name alone, so
  `settings.json`, the switch file, ad's own file names and a `.json` under one of ad's
  folder names stop (another `settings*.json` asks);
- inline code (`node -e`, `python -c`, `perl -e`, `ruby -e`, `bash -c`) that writes
  and builds the path at run time (a home folder, an environment variable, pieces
  joined, characters or base64 decoded): asked, and stopped when it names ad's state;
- a command too long to parse (over 64 KB) that names anything the check protects
  or holds a write operator: stopped (use the file tools for a long write);
- `verify config` that loosens the guard or the Stop check (`guard=off`,
  `stopcheck=warn|off`), run the way `protect off` is: it is the user's switch;
- the packs' own-terminal commands: `packs off`, a `packs config` that loosens a
  switch, `packs handoff rm` and `handoff config`, `packs map accept|adopt` (with
  `--check` it only reads);
- the same commands through the scripts a plugin or the package runs them from
  (`server/` or `bin/` `packs.mjs`, `catalog.mjs`, `report.mjs`), also when a
  variable or a `cd` the check can't follow hides the folder;
- ad's signing key (`memory/wrapup.key`), to read or write it from the shell.

Four kinds of whole command pass, though a rule above would stop them. Anything else on the
line, before or after, and the rules judge it as always:

- `python3 - <<'EOF' … EOF` or `python3 -c '…'` (after at most one `cd <absolute folder> &&`) that
  only opens ordinary files named by plain strings, whatever text it writes: no link, no Python
  file, nothing in a `PATH` folder, nothing protected (not on Windows);
- `test -x|-e|-f|-d <path>`, `[ -x <path> ]` and `command -v <path>`;
- `timeout <time>` before `node`, `npx` or `ad` named by its path in a `PATH` folder, when the same
  command passes with the bare name (not on Windows);
- `node ~/.agent-daemon/memory/launch/run.mjs` with `protect status`, `status`, `help` or `--help`.

Calls of tools other than the shell and the Write, Edit and NotebookEdit file tools (an MCP file
server's `write_file`) are not routed to the check; `doctor` lists this limit. A
plugin-only install (no `setup`) has the check too: the plugin's PreToolUse entry names the
shell and the file tools, and passes through when setup's own entry is installed, so
nothing runs twice.

`AD_ROOT` is ignored unless it is the default root or one you registered (setup, run in
your own terminal with it set, registers it in a sealed file): a repository can carry its
own environment, and ad would then read a key, a switch and settings that the repository
made. An ignored `AD_ROOT` says so once an hour on stderr. The tests of this repository keep theirs.

Claude Code asks or stops as for a rule; bypass and don't-ask modes and Codex
stop. To make such a change yourself, run the command or edit the file in your own
terminal. Codex on Windows runs no check at all, self-protection included, until
your first rule (see below).

It is an enumerated filter, not a sandbox: a program the agent writes and then
runs can still change files.

### Turning self-protection off

`protect off` makes the check stop deciding: the calls above run as any other
call does (your rules still apply). It works only in your own terminal and takes
the same proof as `rules pause`: the review checks (a real terminal, not the
agent's shell, no agent above it) and a 4-letter code ad prints there and reads
back from the console. From the agent's shell, from a script with no terminal and
from piped input it refuses and changes nothing. `--for 30m|1h|1d` (up to 30 days;
one hour by default) ends by itself; `--until-resume` stays off until `protect on`.

- The dialog that shows the code says: "If you didn't just ask for this yourself, don't type the code:
  an agent may be trying to turn off a safety check." (The same goes for `verify config`
  loosening and registering an `AD_ROOT`; see [security](security.md).)
- `protect on` and `protect status` run anywhere: raising protection is never
  refused.
- The state is one file, `~/.agent-daemon/memory/self-protect-off.json`, in the
  part of ad's state the check itself guards. While self-protection is on, writing
  that file from the agent's shell or with a file tool is stopped, and `protect
  off` is one of the commands the agent can't run, however it is wrapped. A file
  that is missing, unreadable, malformed, a link or past its end time means on.
  The record is also sealed: `protect off` signs it with this install's own secret (the
  key the wrap-up proposals use), and a file without that seal (forged, copied from
  another install, or written before the seal) means on, with a note in `doctor` and
  in `protect status`.
- While it is off, the hook log gets `self-protect: off` for each call the check
  skipped, `doctor` shows "self-protection off since … (until …)", and the session
  start says so in one line. `rules` and the starter safety policy are not touched
  (see "Pause and resume" for all three).
- It does not stop something that already runs as you (a program of yours, a
  script you started): it only stops the agent's shell from changing ad.

## If the check fails

ad's rules check fails open. When it crashes, runs out of time (5 seconds),
can't read the call, or can't read or trust your rules file, the tool call runs
as if the check weren't there. ad writes the failure to its hook log, and
`doctor` counts the failures of the last 24 hours (`Rules check mode`). While
you have rules, you also get a notice that the call ran unchecked (where the
check could still print one). The check asks or stops a call only when it ran
and a rule or self-protection matched.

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

## The typed code

A command that lowers enforcement asks for a 4-letter code, after the usual check
that it runs in your own terminal. Those commands are `rules rm`, `rules pause`,
`rules allow-once`, `safety off`, `config review auto`, `ad init` rewriting its
rules check while rules exist, and `uninstall` removing or lowering the rules
check while rules exist.

ad prints the code and what will change to the terminal itself and reads it back
from there, never from stdin, so a script that runs the command blind can't
answer. If you already typed the dialog code in that run, you aren't asked again.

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
| `rules.events` | The size of the log of asked and stopped calls |

`report` has a rules section: your rules (stop and ask, and any whose learning is
gone), stoppable learnings against reminded ones, how often a rule asked or
stopped, allowed-once passes, "ad's own files guarded" (self-protection), and a
pause.

## Limits

How often the matcher matches a look-alike call, and misses a real repeat, on a
frozen test set, and how to run that check yourself: [rules evidence](rules-evidence.md).

File rules see edits made with the agent's file tools, not shell redirects; MCP
tools and nested agents with their own settings aren't checked.

- A rule matches what a call says, not what a script it runs does: a command
  hidden in a script, a variable or `eval` isn't seen.
- A push is judged by its arguments: a push that relies on git config
  (`push.default=matching`, `remote.<name>.push`) or a `GIT_DIR=` prefix may name
  no branch. A branch rule's preview counts every matching command.
- The typed code stops a script that runs a lowering command blind in a terminal
  the agent opened; it doesn't stop a script that drives a terminal (a PTY) or
  reads the screen.
- `report` doesn't count self-protection decisions made when the check itself
  failed. Where Claude Code's settings put ad's check in a group shared with other
  handlers, the group keeps its own matcher, and doctor's "Read included" shows
  what ad asked for, not what the group kept.
- The check fails open: a call it can't check (it crashed, timed out, couldn't
  read the call, or couldn't read or trust your rules file) runs unchecked, so
  neither your rules nor self-protection apply to that one call. The hook log
  and `doctor` show it afterwards. Someone who can break the check or damage
  ad's rules file can therefore get calls through unchecked.
- Not yet verified: the typed code on a real Windows console (the
  [Windows kit](acceptance-kits.md#windows-kit) checks it).

See also: [the starter safety policy](security.md#starter-safety-policy-off-by-default),
[capture, review and forget](review.md), [uninstall](install.md#doctor-repair-status-uninstall).
