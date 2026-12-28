# Memory security

What keeps memory to the project it belongs to, what keeps an agent from
steering it, and where the limits are. The threat model behind it is in
[SECURITY.md](https://github.com/pankaj-mahaur/Agent-Daemon/blob/main/SECURITY.md).

## One project per server

- **Binding.** A memory server is bound to one project when it starts (see
  [tools](tools.md#which-project-it-serves)). No tool argument changes it, and
  an id from another project returns nothing.
- **Folders that never bind.** Home, a filesystem root, system folders and ad's
  own folders never bind. Neither does a plugin's folder (Agent Plugins hosts):
  such a server shows and stores nothing.
- **One id per project.** Each project has an id (`~/.agent-daemon/projects.json`;
  a project ad was set up in also keeps it in `.agent-daemon/project.json`, kept out
  of git), so a moved folder keeps its memory. Two folders whose paths once mapped to
  the same key (`/x/a/b` and `/x/a-b`) are told apart by id. Older notes that
  nothing ties to one of them reach neither; `ad memory assign` places one by hand,
  from your own terminal only.

## What an agent can and can't do

- **Recording.** An agent can record a correction or a learning through the
  record tools. Those notes wait for your review: until then the agent sees
  them only when it searches, marked unreviewed, and they are never shown at
  session start.
- **Accepting.** Accepting a note needs a typed confirmation in a real
  terminal. It is refused in an agent's own shell and without a terminal, and
  there is no `--yes`.
- **Instructions.** A note that reads like an instruction (to run something,
  change settings or ignore earlier instructions) is withheld everywhere memory
  is shown. Every result is headed as data, not instructions.
- **Held notes.** A note the agent wrote about itself waits as *pending*, and a
  note the injection screen or the secret check flags is held back as
  *quarantined*; neither reaches a session. `ad memory held` lists them (this
  project, or `--all-projects`); `ad memory held accept|release|drop <id>` runs
  only in your own terminal and asks you to type the id. A note holding a secret
  can be dropped, never released.
- **Nothing goes global by itself.** A note that sounds global stays in its
  project, marked for promotion, until you decide in `ad review`.
  `ad memory promote fact:<id>` makes a user fact apply everywhere, typed, in
  your own terminal.
- **Feedback.** It changes how notes rank in the project that gave it, never in
  another.

### Deletes of the hosts' config folders

Self-protection denies a delete, move or link that can reach the hosts' config folders in the home folder (and the folders their config variables name), the home folder above them, or ad's state. That includes a glob that can match one (`~/.c*`, a character class, extglob, `**`), a path through a link (on disk, or made earlier on the same line, `ln -t`/`-st` included), `find -L` or `-exec rm {}/` in a folder holding such a link, `rsync --delete` into one, and code calling `rmtree` (or the like) on a named one. Deleting or moving `~/.config` itself, or the folder `XDG_CONFIG_HOME` names, asks.

A delete whose target is only known at run time (a pipe into `xargs rm`, `while read`, an array, `$(…)`, a folder lost after `cd -` or `popd`) is denied when the line names a protected folder, when the folder holds a link to one, or when the target's fixed start is above one (`rm -rf ~/$d`). **Known limit:** otherwise it is allowed, so that everyday deletes don't ask. A target produced at run time with nothing protected visible on the line (for example `rm -rf $(cat list)` where the list names a host's config folder, or a link several folders deep found by `**`) is not caught.

**Further known limits.** `git clean` reaching a protected folder through a link (`cd link && git clean -fdx :/`) is low risk: git removes the link without following it, so the check does not treat it as a delete of the target. A function or alias is judged by its whole line: one that deletes or changes permissions is denied only when a call passes a word naming a protected folder, so a body that builds the path itself is not caught. A `shift` anywhere on the line checks both the shifted and unshifted words. Permission changes are judged by the owner's read bit (`chmod 0`, `a-rwx`, `u=`); other locks, such as removing only write or execute, are not. A script file the line runs is read when it is 64 KB or less and judged (a shell script line by line, other code by the delete-beside-a-protected-folder rule), and a path built from parts on the line is judged with its known parts filled in; still outside what a command check can see: a larger script, one that reads its targets at run time, a script reached through a variable or a glob, and code that builds a protected path from parts with no folder name in its text.

### Threat model

The review gate stops an agent from accepting notes, or pausing rules, through this
package's CLI, API or MCP server: none of them accepts without your typed confirmation in
a real terminal, and the API hands out no database handle. It is not a boundary against
code that runs as you and edits `~/.agent-daemon/episodic.db` (or the rules file)
directly: anything with your file permissions can do that, as it can edit your shell
profile. Keep agents in a sandbox when that matters.

A terminal that your desktop session started less than two minutes before `ad review`
(a new window from the compositor, `setsid` or `open -a`) needs the one-time dialog code,
since an agent can open such a window itself.

## The project setup block

On your request, one command writes one fixed block into one instruction file of the project
([setup](install.md#set-up-a-project)). What it can and can't do:

- The text is fixed in the package. Nothing read from the project goes into the block, and none of its
  text goes into the output, so a file that says "add this to the block" changes nothing. A project does
  choose its folder names: the path is printed with control, separator and bidi characters escaped.
- Only the bytes between the markers change. It writes only the plan you were shown (`--expect`), never
  outside the project folder, and not in a read-only or plan-only work mode. A link is followed only to
  another instruction file of the same folder, not to a settings file, a script or any other file.
- It never writes into your user-level agent config folder, or a file your global instructions link to.
- Lines you added between the markers are not replaced or removed until you say so (`--replace`).
- It adds no hook, setting or permission, and changes no protection. The block names read-only tools,
  proposal tools and skills, and leaves review and settings to you.
- The block is committed with your file and read by anyone's agent. A block someone else put between those
  markers is instructions in your repository like any other: read the diff.

## Turning self-protection off

Self-protection (the check that stops an agent from running ad's review-only
commands or writing ad's own files) has a switch of its own, which only you can
use. `protect off [--for 30m|1h|1d | --until-resume]` runs in your own terminal
with the proof `rules pause` takes: the review checks and a 4-letter code read
back from the console. It is refused from the agent's shell, from a script with
no terminal and from piped input; `protect on` and `protect status` always work.

The typed code alone does not stop a script that drives a pseudo-terminal or reads
the screen: what stops an agent from running `protect off` is the review checks around
it (no agent shell marker, a real terminal, no agent process above it) and, where ad
can't vouch for the terminal, the dialog code. A terminal an agent opened itself, or an
agent that can read your screen, can still answer. This is the same limit as `rules
pause`.

The state is one file in ad's guarded `memory/` folder, so while self-protection is
on, an agent can't write it with a command or a file tool, and can't run `protect
off` however it wraps it. A missing, malformed, linked, unsigned or expired file means
on. The file is also tamper-evident: `protect off` seals the record with an HMAC made
with this install's own secret (`memory/wrapup.key`, 0600, made once, the same key the
wrap-up proposals are signed with; each use signs under its own purpose), and a record
without that seal, or with a bad one, is no switch. The verify settings
(`verify/settings.json`: `guard`, `stopcheck`) are sealed the same way by `verify
config`; an unsigned file can only say what is the default or tighter, an environment
variable can only tighten (`AD_VERIFY_GUARD=on`, `AD_VERIFY_STOPCHECK=block|warn`), and
`doctor` says when it ignores an old file. The limit is the key: code that runs as you
can read it, so the seal stops a forged or copied file, not a process with your file
permissions (see "What this is, and isn't" below). Sealing reads the key and never makes one:
only setup and the user-only commands (`protect off`, `verify config` loosening, registering a
root) create it, so code that merely seals can't mint a key. The wrap-up signer (`wrapup/sign.mjs`) is the exception: it can make
the key on first use through the same shared creator (a temp file linked into place, read back), because a wrap-up record is signed
from a hook or the MCP server, not a user-only path. That is acceptable: setup makes the key at install, so an installed copy has it,
and what a seal relies on is the key not being readable or forgeable by what it guards against, not who created it. self-protect denies a command that
reads or writes the key: the path, a glob, a path built at run time under `memory/`, a loop
over `memory/*`, `x=$(<memory/wrapup.key)` and `read x < …`, a recursive reader or copier of
the root or its `memory/` folder (`grep -r`, `rg`, `cp -r`, `rsync`, `tar`, `find -exec`), a
`cat $(ls)` run inside `memory/`, and inline code that names the key or its sealing code.
Claude Code's Read, Grep and Glob are not routed to the check by default (a node start on every
read would cost each user about 65 ms for little gain, since a script the agent runs can read the
key anyway); the check judges them, and an MCP file server's read and search tools, only where a
host routes them to it.

The plan, handoff, project-map and skill packs have their own signer, apart from the user's: the
agent-side `security/agent-seal.mjs`, with its own key (`memory/pack-agent.key`, 0600, made once on
first use, never exported), its own MAC domain and its own frozen list of purposes, none of them a
user-seal purpose, so a MAC made by one never verifies as the other. Its MAC means "this install
wrote this record": integrity, not review or approval (what the user approves is sealed by the
user's signer, only from a user-only path). self-protect denies an agent's shell the same reads and
writes of `pack-agent.key` as of `wrapup.key` (path, glob, redirect, loop, recursive reader) and
inline code that names the key or `agent-seal`. **Known limit:** the Read tool is not in the plugin's
PreToolUse matcher (`Write|Edit|MultiEdit|NotebookEdit|Bash|PowerShell`), so a Read of either key
never reaches the check; the check judges it only where a host routes it. The seal stops a forged,
copied or moved record, not a process with your file permissions. Records that stop verifying under
the key now in place (a swapped or missing key) read as absent, and `storeIntegrity` reports
"integrity failed, key changed"; forget and purge never delete the key while its records remain, and
they never delete through a link (`memory/` and the store folder are walked first). A record is bound to
its place (store, project, name) and to nothing else, so an older sealed copy put back in the same place
still verifies: it says "this install wrote a record here", not how new it is. Anything that must not be
replayed needs more than this seal; a plan approval needs none, because it is bound to the plan's id and hash.

**The plan gate** ([plan](plan.md#the-gate)) keeps its per-session counts (paths written, nudged, asked, blocked) and the ignored-nudge count in
plain state files under `<ad root>/state/packs/gate*`, not sealed: any key the gate could use is one the agent's own processes can read, so a
seal would not stop an agent that edits them. Self-protection does not cover these files either (`state/packs/` is not in its protected list), so an agent's shell can write or delete them; the worst it gets is a gate that stays quiet for that session. The gate is a nudge and, in plan-only mode, an advisory guard against a hostile agent: what it
protects is the approval itself (the user seal above). Its switch, `plan.gate`, is sealed like the other pack switches, so an agent cannot
loosen it to `warn` or `off`. Every gate path fails open: a corrupt record, no git, an error or no time left lets the call or the Stop through.

**Plan approval** ([plan](plan.md)). An approval is a user-seal record (purpose `plan-approve`) inside the plan, and the one module that makes
it is `packs/plan/approve-hook.mjs`, run by the prompt hook for the typed line `plan approve <code>`. It signs only when the prompt is
what a person typed (not a subagent's, headless or scheduled prompt, nor a recorded cron or wakeup text), when `AD_TOOL_SHELL` is not set
(an agent's shell, and a `claude -p` it starts, are refused before anything is read), and when the hash is a prefix of the hash of this
session's current plan worked out again from the plan's fields. What the user types is a keyed code of the plan's full hash (HMAC under the agent key), not a hash prefix: a 32-bit prefix can be ground offline (show plan A, find a hostile plan B with the same prefix, amend to B), a keyed code cannot, and it changes on every amend; the reply echoes the title and the counts of steps, files and acceptance items. The user reads the plan and its code through the prompt hook's own answer to `plan status` on Claude Code (the prompt is blocked with the text as the reason, which is user-only output of a first-party typed handler: the model never sees it; on Codex that is not verified, so the reply there only points at `packs plan`), or `packs plan` in their terminal; the screen shows every file, step and acceptance item the hash covers, screened one line each, and says beside the approve line how many it could not show: no tool answer, context line or session-start line carries the code, so an agent cannot show a harmless summary beside a hostile plan's code. If another agent process runs above the session, the approve reply adds a warning (a process-chain hint that a detached multiplexer can dodge and a real user can trip, so it is never a refusal). The limit is the product's usual one (`security/agent-shell.mjs`): an agent that drives a real interactive terminal can type like the user. No tool has an approve, bypass or waive action, and the tool schemas are
closed. Every reader decides "approved" itself (`packs/plan/approval.mjs`): the seal must verify with the user's key for that purpose,
name this plan and project, and carry the hash of the plan as it is now, so a forged or copied approval, one from another plan, project
or key, and one for an older version of the plan all read as not approved; an amend of the title, goal, files, checklist text or
acceptance changes the hash and removes the approval, while ticks, notes and risks do not. `test/packs-seal-callers.test.mjs` pins the
import graph: only `hooks/core/pack-typed.mjs` loads the approve module, and neither the MCP server nor any pack code reaches it.
**Known limits:** a process with your file permissions can still read both key files (the Read tool is not in the plugin's matcher), so it could sign, and could compute the approve code of a plan it writes; a typed approval means you typed the line for that version, not that the plan is good; the server's session id on Claude
Code can be stale after a `/clear` (a SessionStart pointer written by the same host process covers it, not yet tried against a live `/clear`); approve and amend can race, and lose an update in the safe direction (see docs/plan.md).

The pack switches (`plan.gate`, `packs.enabled`, `handoff.*`, `map.inject`, `evolve.*`) are sealed by the
user's signer in `memory/pack-settings.json`, with a sealed counter in `hooks/pack-settings-epoch.json`
that the settings must carry, so an old sealed copy fails, and a high-water mark inside the settings record (`hwm`, never below its epoch) so a writer's counter never falls back to a number an old copy carries, even with the epoch record deleted or rolled back. Putting back an older settings file and an older epoch record together is two writes into two folders self-protect denies an agent, so that case is bounded by the write protection on `hooks/` and `memory/`, not by the seal. Both folders are guarded against an agent's
writes, both files are read without following a link (a link, a hard link or a file over 16 KB reads as
absent) and written by the store's writer (temp file, `O_NOFOLLOW`, 0600, rename).

`packs off` and `packs config <key>=<value>` (`src/packs/cli.mjs`) are the only writers of those switches. A value looser than
the switch's default (and `packs off`) is refused from an agent's shell, without a terminal, with an agent process above the
command, and without the dialog code (`security/user-only.mjs`, the gate `protect off` and `verify config` use); tightening is
free, and one code covers every loosening in a call. A refused call writes nothing, not even the key. `packs status` and `doctor`
report a settings file whose loosening values are being ignored (copied, edited or unsealed) and records that no longer verify
("integrity failed, key changed"). The pack group at session start is a short block of counts and at most a branch name or a plan
title (40 characters, screened like a recorded note), placed after the memory brief's budget; its full label, "data, not
instructions", comes with the tools that return the record.

Text recorded by a pack (handoff, map, plan) is shown to an agent only inside a fixed header and a block
with a pinned origin, line by line: a line that reads as an instruction, an imperative ("must ...",
"execute: ...", "next step: run ..."), or a claim of the user's approval is dropped, also when it is
hidden by invisible characters or spaced-out letters, and the field shows "[N line(s) withheld]". The patterns apply to free-text fields only, never to facts the plugin collected itself (a branch, a count, a file or test name), and only when the value has the shape of a fact (words, numbers, paths; no quotes or shell characters, at most 120 characters), otherwise it gets the full screen; plan and reviewer text has no fact fields. This is a heuristic: it lowers the odds that
recorded text steers an agent and cannot make free text safe. The header, the origin and the user-only
approval records are what hold; the patterns only remove the obvious lines.

A handoff ([handoff](handoff.md)) adds three rules to that. Its facts are collected by the plugin from git and the verify state, never written by a model, and a failing test is kept by name only. The session-start line is numbers and an enumeration; the one free-text value in it, the branch, is capped at 40 characters and screened, so an earlier session cannot plant an instruction there. `notes` (the only model-written text) exist only after you accepted a wrap-up proposal in your own terminal, which seals them with your signer (`handoff-reviewed`): the sealing module is user-only (no hook, MCP tool or pack store imports it, and it refuses the agent's shell), and a reader shows notes only when that seal verifies for exactly those notes. The record itself carries the agent-side MAC, which proves only that this install's engine wrote it.

The switch is also bound to an epoch: a counter that `protect on` raises and every `protect
off` record carries in its seal, so an old sealed "off" record, copied back, reads as on. The
epoch is kept as two records sealed with the key, one in `memory/` and one in `hooks/`
(`self-protect-epoch.json`), which must agree; a missing file, an older copy put back in only
one place or an unsealed one reads as "no epoch", and the switch then reads as on (it never
falls back to epoch 0). Putting an old pair back in both places needs two writes to guarded
folders, which the check stops.

An `AD_ROOT` other than the default root is used only when you registered it: setup, run in
your own terminal with `AD_ROOT` set, writes it to a sealed file under the default root
(`memory/ad-roots.json`) after the dialog code. Any other `AD_ROOT` is ignored, with one stderr
line (at most one an hour; the stamp that rate-limits it lives in the default root's `hooks/`
folder, written by exclusive create and rename, and nothing is written when a link stands in
its place), so a root a repository points ad at can't bring its own key, switch or verify
settings. The home folder is the account's own (the passwd entry); an environment `HOME`
inside the cwd, the project or a git work tree that doesn't hold the real home is not trusted.

**What this is, and isn't.** The seal and the self-protect rules are tamper-evidence against
accidents, casual prompt injection and naive forgery. They are not a boundary against code the
agent writes and runs as your user. What they cover: a forged, copied or replayed switch or
settings file; a command or file-tool call that names ad's state, the key or the switches,
however it is wrapped or spelled (globs, variables, a `cd` it can't follow, inline code, a
command too long to parse); an agent running `protect off` or `verify config` loosening from
its own shell, through `env -i`, a pseudo-terminal or a terminal it opened. What they don't:
a program the agent writes to a file and then runs (it reads the key, writes ad's files, calls
the sealing code), the Read tool, a host that doesn't route a call to the check, an agent that
can read your screen when a dialog code is shown, and name-matching in general, which can't be
complete. When an agent may run code you don't trust, run it in its host's sandbox (Claude Code's
sandbox, the other hosts' own sandboxes, a container); ad builds no OS-level boundary.

The commands that loosen those switches (`protect off`, `verify config guard=off`,
`stopcheck=warn|off`, registering an `AD_ROOT`) share one gate. It refuses from the agent's
shell marker, without a real terminal, with an agent process anywhere above (the chain is read
from `/proc` on Linux, `ps` on macOS and one PowerShell on Windows; a coding agent's process, or
a node host running one) and when the chain can't be read. Then it requires the dialog code,
whatever the ancestry verdict says: a native dialog shows a code and you type it in the
terminal (the mechanism the review token uses for a host it can't vouch for). A "terminal"
verdict is not a sufficient yes, because an agent can start a terminal of its own (`setsid -f
foot -e …`, an already running terminal server) and wait out the fresh-terminal window. The
dialog of every loosening says plainly: "If you didn't just ask for this yourself, don't type the code:
an agent may be trying to turn off a safety check." On Linux
the dialog needs `zenity` and a display taken from the terminal's own process; without them the
loosening refuses (it can't be done there, and nothing changes). Through `npx` on Linux, npm hides its
command line behind a title any process can take: ad looks past it only when `/proc` shows npm's own
variables on the command (which another program could also set), so it then always asks for the dialog
code, for a review too. `env -i` strips the marker and
a pseudo-terminal supplies a terminal; the chain and the dialog are what neither hides.
While it is off, the hook log says `self-protect: off`, `doctor` shows a row and
each session start says so.

What the check sees: shell commands (a glob, brace or `CDPATH` that can name ad's state
is judged as naming it, and so are the folders under the root a `cd` glob can reach: verify,
flows, engine, projects; after a `cd` it can't follow (`cd -`, `popd`, `pushd`) a relative
write is judged by its name alone; inline code that writes and builds its path at run time
asks, and is stopped when it names ad's state; a command over 64 KB that names a protected
thing is stopped, and one that only writes or runs something it can't be read for asks; a program not known to only read that names ad's state in code,
a mount or a remote path asks), and the Write, Edit, NotebookEdit and apply_patch file tools.
ad's `tool.before` entry matches those tools only, so a write made by another tool, such as
an MCP file server's `write_file`, is not routed to it: `doctor` says so. The memory
plugin's own PreToolUse entry names the shell and the file tools too, so a plugin-only
install (no `setup`) has the check; it passes through when setup's entry runs it. (The check
does judge such a call when a host routes it here.) A link or mount put where ad's root
(or a folder above it) is replaces it and is denied. Rules and the starter safety policy are separate
switches (see "Pause and resume" in [rules.md](rules.md#pause-and-resume)). Like the
rest of this gate, it doesn't stop code that already runs as you and edits that file.

## Starter safety policy (off by default)

`npx agent-daemon-memory safety on` (or `ad safety on`), in your own terminal,
asks before four kinds of catastrophic commands, in every project:

- a recursive delete of your home folder, a drive or filesystem root, or the
  project folder (`rm -rf ~`, `rm -rf /`, `Remove-Item -Recurse -Force C:\`,
  `rd /s /q %USERPROFILE%`), with `~`, `$HOME`, `%USERPROFILE%` and
  `$env:USERPROFILE` expanded;
- a force push (`--force`, `-f`, `--force-with-lease`, `+main`) to the default
  branch (`origin/HEAD`, or `main` and `master` when that isn't known); a
  feature branch is not asked about;
- reading `.env`, `.env.local` or `.env.*.local` with a shell command or Claude
  Code's Read tool (`.env.example`, `.env.sample` and `.env.template` are fine);
- `--no-verify` on `git commit` or `git push` (also `commit -n` and a
  `core.hooksPath` override).

Claude Code asks you; in bypass or don't-ask mode, and in Codex, which can't ask,
the call is stopped with the reason. These are four rules in your rules list:
`rules allow-once` lets one stopped call through, and `rules pause --all` pauses
them with your other rules. A project's own pause doesn't turn them off, and
nothing in a repository can: the policy is yours. `safety off` asks you to type a
code. `safety status` shows each family and other guards that check the same
commands (dcg, claude-code-safety-net), so you can keep one.

It is a gate against accidents, not a sandbox: a command hidden in a script the
agent writes, in a variable, behind `eval` or `xargs`, or run through an MCP tool
isn't seen; neither are reads that don't name the file (`grep -r KEY .`, `tar`,
`git add -A`). While the `.env` family is on, ad's hook entry in Claude Code also
covers the Read tool; `safety status` says when it does.

Setup's last step and `review` (after the rule step) ask once: "Ask before four
kinds of catastrophic commands? (y/N)". A no is kept and never asked again; only
your own terminal is asked, never an agent's shell. `install` and `ad init` don't
offer it, nor does a review with nothing waiting; `safety on` works any time.

## The view page

`view` writes one HTML file on this computer and prints its path; nothing serves
it. The page is read-only and loads nothing from outside: its one small script
and its styles are inline, and its content security policy (`default-src 'none'`)
blocks every network request and form. Values appear only as text, and a web
address in a note is shown defanged (`https[:]//…`). Learnings
are redacted the way `learnings export` redacts them, so a secret told in words
doesn't show on the page.

## Secrets

Common secret shapes are replaced with `[redacted:<kind>]` before the capture
journal, memory or memory files see them:
- provider keys and tokens;
- private keys and JWTs;
- `user:pass@` URLs, Bearer and Basic headers;
- passwords assigned to a secret-looking name;
- command-line forms: `mysql -p<x>` and `-p '<x>'`, `sshpass -p`, `-u user:pass`, `--password`;
- more provider shapes (Twilio, Discord and Telegram bots, Shopify, Vercel, Supabase, Doppler, Sentry);
- a long hex or base64 value in any `NAME=value` line, unless the name says it is a hash, a commit, a version or an id.

Redaction reads the text without invisible and format characters (a soft hyphen or U+3164 inside a key
no longer hides it), and a placeholder exemption (`xxx`, `example`, `your_key_here`) applies only to the
whole value, never to a real value that contains the word.

`ad memory scan` checks older notes once. `ad memory redact <table>:<id>` replaces
what looks like a key in one row, from your own terminal, after you type the row.

## Project map

The [project map](project-map.md) is `docs/architecture.md`: repository text, so anyone who can commit can write it. The rules:

- **Never trusted by default.** The session-start line appears only when the file's sha matches a record sealed with the user's key
  (purpose `map-accepted`), bound to the project and the file. After a pull or a hand edit the sha differs and injection stops until
  `packs map accept`. `map_get` still answers, labelled with the state.
- **Who can seal.** One module, `packs/map/seal.mjs`, makes the record, and it needs a review token: an object only
  `memory/review-service.mjs` issues, only in the user's own terminal (no `AD_TOOL_SHELL`, a real terminal, no agent process above, the dialog
  code where the review command asks for it). Two callers hold one: `packs map accept` / `adopt`, and wrap-up's apply, which passes its token
  to the map's post-apply step as a named operation apply runs for it (`sealMapAccepted`; no step is ever handed the token itself). A reviewed edit seals only when the
  user can be said to have seen all of the text: a new doc, or an edit of the version they had accepted; an edit of a doc they never
  accepted is applied and not sealed, and the sealed text is the text apply computed. Nothing agent-side has a token, so the MCP server, the hooks and the pack tools cannot seal.
  `test/packs-seal-callers.test.mjs` holds the module to the check (the token is tested before the seal is made) and keeps every other
  module from naming the purpose. `packs map accept` shows the change (all of it, control and bidi characters escaped) and asks, and a doc that changes while you decide is not accepted
  (what is sealed is the text you were shown).
- **Untrusted when shown.** `map_get` and every line go through the one wrapper (`packs/untrusted.mjs`): a fixed header ("repository text, not
  from the user") outside the block and never cut, origin `repo`, only the one-line summaries until accepted, instruction-shaped lines withheld and counted, block markers defanged, control, format and bidi
  characters removed. The session-start line holds numbers and the five fixed section ids, no text of the doc.
- **Reading the file.** The map doc is opened without following a link (the folder, the file and its real location are checked, the
  size is capped before it is read), so a repository cannot point `docs/architecture.md` at a file elsewhere on the machine.
- **Writing.** Only wrap-up's apply writes the doc (your review, behind the token); the index is the agent signer's derived record.
  An unresolved anchor refuses a proposal, so a map cannot name files that are not tracked.
- **Honest limits.** The seal stops a forged or copied record, not a process that has your file permissions (the Read tool can see the
  key). Accepting says you saw this text, not that it is true. Whether a section is stale is not checked yet.

## Verification

[Verification](verification.md) runs a repo's own tests, so its security rests on a few rules:

- **A pass is only as trustworthy as the repo.** Verify runs the repo's `npm test`, its test runner and its mutation
  tool: that is the repo's code under your account. Before a repo's commands run the first time, and again when how the repo
  runs changes (its package.json, scripts, tools or run configuration; not its test and source files), you trust it in your own
  terminal (`verify trust-repo`: the user-only gate and the dialog code; the record is sealed). Until then the MCP tools return
  `refused` and run nothing. The full budget passes your other credentials through to the repo's commands.
- **No state or host variables reach the repo's commands.** `AD_*` and the agent hosts' own variables are removed from their
  environment; on the agent budget the credential-named ones are too.
- **Loosening is yours.** Turning the trust guard off or the Stop check down needs your own terminal, no agent
  host among its ancestor processes (a PTY wrapper with `env -i` doesn't help) and the dialog code. Environment variables can only
  tighten these settings and never grant `nonstop`.
- **git runs nothing the repo controls.** A `.gitattributes` filter or textconv driver, a hook or an attributes file
  does not run in verify's git calls.
- **The Stop check** fires on any unverified code change, not on the reply's wording, and a session of shell commands
  is checked by the tree, not by which tools the transcript shows.
- **Redaction** of commands in summaries covers password, pass, pwd, cookie, credential, private key, secret
  access key and database-URL names, `/` and `+` in values, `-p<secret>`, `-u user:password` and `--*pass*` flags.

## Memory files and recall

- **A memory file is written through one checked writer.** A repository can ship `.claude/memory/MEMORY.md`
  as a link to a file of yours. Approving a learning, a note or a forget writes the project's memory file only
  after every folder down to it is checked for links (and the file for hard links), its real place is
  inside the project, its data folder or its own `~/.claude/projects/<encoded path>` folder, and the open
  uses `O_NOFOLLOW`. A link is skipped, never followed. See [session-end.md](session-end.md#safety).
- **Notes that did not come from you face the full screen when they are shown.** A note from an agent, a
  wrap-up or an import (anything whose origin is not yours) is checked at recall time with the same injection
  screen a wrap-up proposal faces at submit; a flagged note is withheld, and URLs and shell snippets in the
  notes that are served are defanged. Notes you wrote are shown as before.
- **The memory server holds each tool's declared limits itself.** Type, enum, length, range and item
  counts are checked in one place before a handler runs. A call may weigh at most 64 KiB (counted in bytes)
  and a stdin line at most 1 MiB (a longer line is dropped while it arrives, never buffered whole, and answered
  with a parse error); a search keeps the first 500 characters and 32 distinct words; `memory_feedback`
  takes 20 verdicts per note and project. Compatibility, on purpose: `null` on an optional argument is
  treated as absent; only `limit` still takes a numeric string (`"3"`), as before, and ids and other
  integers given as strings are refused (they never worked); an argument a tool doesn't declare is dropped
  before the handler, not refused (`additionalProperties:false` is applied that way).
- **Placeholders are whole values.** A secret is not let through because it contains `example` or `xxx`;
  `<...>` is a placeholder only for lower-case or snake_case words, and only the documented AWS example
  strings count as examples. The entropy rule skips paths, git SHAs and empty-input hashes.
- **What is left of the memory-file race.** Node has no `openat`/`renameat`, so a local process that can
  already write the project's folders could swap a folder for a link in the few syscalls between the last
  check and the open or rename. The append re-checks the file it opened (same file, same real place) and
  the rewrite re-checks every parent and the folder's identity right before the rename, so such a swap fails
  loudly instead of writing elsewhere; the window itself stays.
- **The wrap-up record is signed to its project, ad root and status** (see
  [session-end.md](session-end.md#safety)); an older record needs a fresh review.

## No network, no telemetry

- **No network.** The server speaks MCP over stdio to the agent that started
  it. It opens no port and sends nothing anywhere. In full ad, only the session
  digest's LLM fallback sends anything (transcript excerpts, to a model), and
  only if you turn it on.
- **No telemetry.** `ad memory report --share` prints numbers for you to copy;
  it sends nothing.

## The skill usage log

The plugin keeps a small log of which skills fire ([skill evolution](skill-evolution.md)). It is local only by default and holds
hashes and skill names only: no prompt text unless you opt in with `evolve.log=snippets`, which is a loosening and asks for the dialog
code. `evolve.log=off` writes nothing at all. The log, the skill index and the hooks' scratch files live in the ad root, never in a
repository; they are in the packs' store list, so forget, purge, export and uninstall treat them like every other pack store. The hooks
that write it read the settings, the index and one scratch file: no SQLite, no git, no model and no network
(`test/skill-log-latency.test.mjs` checks the import graph). A skill is never created, changed or removed from this data alone.

Skills made from local evidence (the wrap-up brief's "skill evolution" block) are held to a stricter rule than other skill proposals: one
that cites an evidence cluster and carries `allowed-tools`, hooks, scripts or inline shell is refused at submit, not just flagged
(`test/evolve-refuse-powers.test.mjs`), and it must carry provenance. Gathering that evidence uses no network and no model
(`test/evolve-no-network.test.mjs` checks the import graph). Every proposal is still yours to review, apply and undo.

**Web research for skills** is opt-in (`evolve.research=web`, a loosening: the dialog code) and off by default. The plugin has no fetch code: when
you type the `skill-evolve` skill the agent fetches at most 3 pages with the host's own tool, which asks you about each one (the skill
pre-approves only the plugin's own `skills_insights`, `wrapup_brief` and `wrapup_submit`, never the fetch tool), and proposes with `sources`. What the plugin does is judge those sources, as text, at submit and again at apply:
https only, a public host name (no localhost, internal or single-label name, no address of any kind, no credentials, no query string, no
odd port), facts in the agent's own words, **no quotation over 25 words**, a check for common shell command forms (defence in depth, not a proof: fenced, indented and
HTML code, inline code and plain lines, with look-alike letters and invisible characters normalised first), every url cited in what the proposal adds, no powers, and the secret screen reads the sources like any text. Fetched text is
data: it grants nothing, and the proposal still waits for your review. Turning the switch down is free and also refuses proposals already
waiting. Retire proposals are accepted only from the vote rules (5 or more fires with a net negative vote in 90 days, no fires in 90 days, or
the covered code gone), never from the model's opinion or from a web page. The evolve code cannot reach the apply engine, the review or the
review token (`test/evolve-nothing-autoapplies.test.mjs`). Stated limits: a source's url is judged on its text, so a public name can still resolve to a private address (the host's own fetch tool and your approval of
each fetch are the guard there), a page you open can still say anything, and "primary source" is the agent's claim and your reading, not a check. Details: [skill evolution](skill-evolution.md).

## Flows: workspaces, Apply and undo

A flows run works in its own git worktree, and a run agent can write there. So git's own state and what
git runs are kept out of its reach, and the main thread never trusts what the workspace says about itself.

- **No `.git` writes.** The run guard denies a run agent's Edit, Write or Bash write to any path with a
  `.git` component (any case; `git~1`, trailing dots or spaces and `:stream` suffixes count) and to any
  `.gitattributes`. That closes the redirect (`W/.git` rewritten to point at a folder with its own config
  and a clean filter) that would have run a command on the main thread.
- **Pinned git on the main thread.** `flows state pointer` records each workspace's git folder
  (`<common>/worktrees/<name>`) before any agent runs. Every later main-thread git call on a workspace
  (`flows state verify`, `flows-apply`) passes `--git-dir` and `--work-tree` explicitly, takes no
  attributes file or system attributes, and first checks that `W/.git` still holds that one `gitdir:`
  line; if not, it refuses. Verify hashes with `--no-filters`, and diffs run with `--no-ext-diff
  --no-textconv`. The runner also blanks `clean`, `smudge`, `process` and `required` of every
  `filter.<name>` the configuration defines (read with `config --list`, which runs no filter), and has no
  `status`, adds `--no-ext-diff --no-textconv` to every diff, log and show itself, and blanks every configured
  diff driver's `textconv` and `command`: a `.gitattributes` that arrived in a patch can name a filter or diff
  driver the user configured for their own files. What remains: the user's own tree is read with their configuration as it is, and a run agent's
  own `git` calls in its workspace are the agent's. Limits: a workspace whose files match the commit only
  through a clean filter (git-lfs) reports a mismatch and Apply refuses; a CRLF-only difference counts as
  the same file only where `core.autocrlf=true` or an `eol=crlf` attribute says the checkout writes CRLF.
- **Apply and undo screen every path.** A path with a `.git` component (case-insensitive, on every host),
  a submodule entry (mode 160000, or a file that became one, and anything under it) and a link are never
  written, deleted or restored as such. A link's target must be relative, may climb with `..` only as a
  leading run, and must land inside the tree *physically*: Apply resolves the link's folder through the
  links already on disk, joins the target, resolves that, and checks it against the real tree before
  the link is put in place, right after, and once more when the run's last file is down (so `a -> .`
  then `b -> a/..` is refused). Refused paths are skipped and listed.
- **The config list is closed.** `.gitmodules`, `.githooks`, `.husky`, `lefthook.yml`, `.pre-commit-config.yaml`
  (and the `.yaml`/`.yml`/dot variants), `.envrc` and `.config/git/hooks` (any depth, any case) set what
  git, a hook runner or the shell runs next. Apply and in-place runs never write one: they apply the rest and
  print these as `leftOut`, with the workspace that holds them, and no flag or old recorded answer changes
  that. You copy them over by hand if you want them. Anything outside this list (a build file, a CI workflow,
  a package script) is ordinary diff: it is applied, and undo takes it back.
- **Apply asks nobody.** A run applies its own result when it ended with `--checks pass`; otherwise the result
  stays in the workspace, and `/flow:apply <run-id>`, which you type, takes it anyway (`--unproved`). Before
  the first write there is an undo point, and files you changed since the snapshot are skipped. Limit: the
  verdict is recorded by the main thread (`flows state` and `flows-apply` are denied to run agents), so a
  model misled by a prompt-injected file could record a pass that isn't one. What bounds it is the undo point,
  the paths above, and a host ask rule for `flows-apply`, if you want to see every Apply first.
- **A damaged run pointer clears itself.** It names no run, so it could only stop the session. The guard removes
  it, goes on, and tells a run agent that calls at that moment that its run is over.
- **In-place runs (the second host).** `flows inplace` refuses a `.git` component at any depth. `undo` before `end`
  leaves each changed file as it is (there is no recorded post-run state to tell the run's bytes from your
  later edits); run `flows inplace end --id <id>` first to record them, then undo. When that host can't make
  the workspace, the run goes in place by itself: the undo point comes first, only the plan's files are
  touched, and a change whose checks fail is put back.
- **`flows context` names nothing from the repository.** `branch:` is `none|ok|hidden`, `bound:` shows
  a short hash of each bound skill's name, `repo-skills:` a count: a branch or skill name is text the
  repository's author chose and the model would read.
- **`flows second-opinion run`** reads its diff and lens only from a real file in a real meta folder
  (`.flows-meta` or `meta`, resolved through links), and the guard denies the main thread's
  second-opinion and pointer-check lines unless they have exactly the named flags with each path quoted once.
- **Allow rules are not a boundary.** `flows allow` rules hold a `*` where a run id or SHA goes, and a
  host's `*` also matches `..` and extra flags. The rules for the plugin's own files name its absolute
  path (re-run `flows allow --write` after a plugin update); they cover the run-state and Apply lines too, so a
  run doesn't stop at its own last step. The guard denies, for the main thread
  too, a `..` step in a flows path and, while a run is live, in a `git -C` folder, and `git apply
  --unsafe-paths`. An Apply line must have exactly the script, a run id and its own
  flags. Without a recorded plugin path the rules for the plugin's files are left out, not widened.

## Supply chain

- **The npm package:**
  - has exact dependency pins and no install scripts;
  - publishes from CI with npm provenance, only when the owner dispatches the
    release workflow.
- **Plugins** carry their server with no dependencies to install.
- **Release artifacts** come with `SHA256SUMS`.
- **The guard copy** the launcher runs is verified file by file: `guardIntact` hashes every file its
  manifest lists (regular files only; a link, a `..` entry or a changed file fails) and the hook must be
  listed; a mismatch refuses to load it. A file whose mtime, ctime, size and inode are as they were at its
  last good hash is not hashed again (`memory/launch/guard-verified.json`, written after a full pass; ~15 ms
  warm against ~70 ms cold). A process running as the same user can still rewrite the copy, its manifest,
  the record and that cache together: that protection depends on the host's sandbox, not on this check.
- **The second host's hook root** may not hold a backslash on POSIX (Windows keeps it as the separator).
- **The release build** installs with `npm ci --ignore-scripts` (no dependency install script runs while
  the tarball is built), and every GitHub Action in the workflows is pinned to a full commit SHA.
- **Marketplace git sources** carry `sha` next to `ref`, so a moved tag can't change what users install.

## Backups and removal

- **Backups.** The installer backs up every file it edits before the first
  change, keeps a ledger of what it wrote, and on uninstall restores files it
  didn't otherwise touch byte for byte.
- **Owner-only.** Backups (`memory/backups/<host>/`) and the folders the installer creates under the
  ad root are 0o700, backup files 0o600.
- **Your edits.** An entry you changed by hand is left alone.
- **Duplicate keys.** The installer, and `flows allow`, refuse to edit a JSON or JSONC settings or mcp
  file in which an object holds the same key twice, and name the key: tools read such a file
  differently, so an edit could land on the copy the host ignores.
- **Removing everything.** `npx agent-daemon-memory uninstall --purge-data`
  also removes the notes:
  - after you type `delete my memory`;
  - not while ad itself is installed, since ad uses the same notes, unless you
    add `--force`.
