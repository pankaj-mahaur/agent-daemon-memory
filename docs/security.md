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
  record tools. Those notes are used in their project at once, tagged unreviewed
  wherever an agent sees them. They never become a rule, never apply to another
  project and are left out of `learnings export` until you accept them (`ad state export`, your
  own move to another computer, carries them along, still unreviewed).
- **Accepting.** Accepting a note is one y/N in your own terminal (`--yes` answers
  it). It is refused in an agent's own shell and without a terminal.
- **Instructions.** A note that reads like an instruction (to run something,
  change settings or ignore earlier instructions) is withheld everywhere memory
  is shown. Every result is headed as data, not instructions.
- **Held notes.** A note the injection screen or the secret check flags is held back as
  *quarantined* and never reaches a session. Every note is screened again when it is
  read, so one an older version stored is held to the same test. User facts follow the
  same rules: used in the project they were seen in, tagged unreviewed unless you typed them. `ad memory held` lists them (this
  project, or `--all-projects`); `ad memory held accept|release|drop <id>` runs
  only in your own terminal, after one y/N. A note holding a secret
  can be dropped, never released.
- **Nothing goes global by itself.** A note that sounds global stays in its
  project, marked for promotion, until you decide in `ad review`.
  `ad memory promote fact:<id>` makes a user fact apply everywhere, typed, in
  your own terminal.
- **Feedback.** It changes how notes rank in the project that gave it, never in
  another.

### Threat model

The review gate stops an agent from accepting notes, or pausing rules, through this
package's CLI, API or MCP server: none of them accepts without your yes in
a real terminal, and the API hands out no database handle. It is not a boundary against
code that runs as you and edits `~/.agent-daemon/episodic.db` (or the rules file)
directly: anything with your file permissions can do that, as it can edit your shell
profile. Keep agents in a sandbox when that matters.

## The project setup block

On your request, one command writes one fixed block into one instruction file of the project
([setup](install.md#set-up-a-project)). What it can and can't do:

- The text is fixed in the package. Nothing read from the project goes into the block, and none of its
  text goes into the output, so a file that says "add this to the block" changes nothing. A project does
  choose its folder names: the path is printed with control, separator and bidi characters escaped.
- Only the bytes between the markers change. It writes only the plan you were shown (`--expect`), never
  outside the project folder. A link is followed only to
  another instruction file of the same folder, not to a settings file, a script or any other file.
- It never writes into your user-level agent config folder, or a file your global instructions link to.
- Lines you added between the markers are not replaced or removed until you say so (`--replace`).
- It adds no hook, setting or permission, and changes no protection. The block names read-only tools,
  proposal tools and skills, and leaves review and settings to you.
- The block is committed with your file and read by anyone's agent. A block someone else put between those
  markers is instructions in your repository like any other: read the diff.

## The delete block and your own settings

**The delete block.** One check stops an agent's call that would delete, move away or empty
`~/.claude` (its settings, `CLAUDE.md`, the whole `projects` or `skills` folder), `~/.claude.json` or
the memory folder. It denies and never asks; the agent goes on with the rest. What it covers, what
passes and how to switch it off: [rules](rules.md#the-delete-block). It replaced the older
self-protection, which also stopped writes to ad's files, host settings and startup files: those
are not checked any more, so your host's own permissions decide them.

**Updates.** An agent may run `update`, which only refreshes an install you made: the same hosts and choices, never an
older version ([install](install.md)). `install`, `setup`, `repair` and `uninstall` stay yours.

**Your own settings.** The commands that loosen a setting (`protect off`, `verify config guard=off`,
`packs off` and a `packs config` that loosens, registering an `AD_ROOT`,
`rules rm`, `rules pause`, `safety off`) share one gate. It refuses with the agent-shell marker
(`AD_TOOL_SHELL`), without a real terminal, and with a coding agent's process anywhere above (the
chain is read from `/proc` on Linux, `ps` on macOS and one PowerShell on Windows). In your own
terminal the command just runs: there is no dialog and no code to type. An agent that tries gets one
line: the setting is yours, nothing changed, carry on. An agent that drives a real terminal of its
own is outside this gate.

**Seals.** The verify settings (`verify/settings.json`: `guard`), the packs' switches and the registered
roots are sealed with an HMAC made with this install's own secret (`memory/wrapup.key`, 0600, made
once, the same key the wrap-up proposals are signed with; each use signs under its own purpose). An
unsigned file can only say what is the default or tighter, an environment variable can only tighten
(`AD_VERIFY_GUARD=on`), and `doctor` says when it ignores an old file. Sealing reads the key and never
makes one: only setup and the user-only commands create it. The wrap-up signer (`wrapup/sign.mjs`) is
the exception: it can make the key on first use through the same shared creator, because a wrap-up
record is signed from a hook or the MCP server. The limit is the key: code that runs as you can read
it, so a seal stops a forged or copied file, not a process with your file permissions.

The plan, handoff, project-map and skill packs have their own signer, apart from the user's: the
agent-side `security/agent-seal.mjs`, with its own key (`memory/pack-agent.key`, 0600, made once on
first use, never exported), its own MAC domain and its own frozen list of purposes, none of them a
user-seal purpose, so a MAC made by one never verifies as the other. Its MAC means "this install
wrote this record": integrity, not review or approval (what the user approves is sealed by the
user's signer, only from a user-only path). The seal stops a forged,
copied or moved record, not a process with your file permissions. Records that stop verifying under
the key now in place (a swapped or missing key) read as absent, and `storeIntegrity` reports
"integrity failed, key changed"; forget and purge never delete the key while its records remain, and
they never delete through a link (`memory/` and the store folder are walked first). A record is bound to
its place (store, project, name) and to nothing else, so an older sealed copy put back in the same place
still verifies: it says "this install wrote a record here", not how new it is. Anything that must not be
replayed needs more than this seal.

The pack switches (`packs.enabled`, `handoff.*`, `map.inject`, `evolve.*`, `catalog.serve`, `guide.tools`) are sealed by the
user's signer in `memory/pack-settings.json`, with a sealed counter in `hooks/pack-settings-epoch.json`
that the settings must carry, so an old sealed copy fails, and a high-water mark inside the settings record (`hwm`, never below its epoch) so a writer's counter never falls back to a number an old copy carries, even with the epoch record deleted or rolled back. Putting back an older settings file and an older epoch record together is two writes into two folders self-protect denies an agent, so that case is bounded by the write protection on `hooks/` and `memory/`, not by the seal. Both folders are guarded against an agent's
writes, both files are read without following a link (a link, a hard link or a file over 16 KB reads as
absent) and written by the store's writer (temp file, `O_NOFOLLOW`, 0600, rename).

`packs off` and `packs config <key>=<value>` (`src/packs/cli.mjs`) are the only writers of those switches. A value looser than
the switch's default (and `packs off`) is refused from an agent's shell, without a terminal, with an agent process above the
command (`security/user-only.mjs`, the gate `protect off` and `verify config` use); tightening is
free, and one code covers every loosening in a call. A refused call writes nothing, not even the key. `packs status` and `doctor`
report a settings file whose loosening values are being ignored (copied, edited or unsealed) and records that no longer verify
("integrity failed, key changed"). The pack group at session start is a short block of counts and at most a branch name or a plan
title (40 characters, screened like a recorded note), placed after the memory brief's budget; its full label, "data, not
instructions", comes with the tools that return the record.

Text recorded by a pack (handoff, map, plan) is shown to an agent only inside a fixed header and a block
with a pinned origin, line by line: a line that reads as an instruction, an imperative ("must ...",
"execute: ...", "next step: run ..."), or a claim of the user's approval is dropped, also when it is
hidden by invisible characters or spaced-out letters, and the field shows "[N line(s) withheld]". The patterns apply to free-text fields only, never to facts the plugin collected itself (a branch, a count, a file or test name), and only when the value has the shape of a fact (words, numbers, paths; no quotes or shell characters, at most 120 characters), otherwise it gets the full screen; plan and reviewer text has no fact fields. This is a heuristic: it lowers the odds that
recorded text steers an agent and cannot make free text safe. The header and the origin are what hold; the patterns only remove the obvious lines.

A handoff ([handoff](handoff.md)) adds three rules to that. Its facts are collected by the plugin from git and the verify state, never written by a model, and a failing test is kept by name only. The session-start line is numbers and an enumeration; the one free-text value in it, the branch, is capped at 40 characters and screened, so an earlier session cannot plant an instruction there. `notes` (the only model-written text) reach the next session at once, inside the same block and screened line by line, with a line that says the agent wrote them and nobody reviewed them. A record says "reviewed by the user" only when a seal made in your own terminal (`handoff-reviewed`) verifies for exactly those notes: the sealing module is user-only (no hook, MCP tool or pack store imports it, and it refuses the agent's shell). The record itself carries the agent-side MAC, which proves only that this install's engine wrote it.

An `AD_ROOT` other than the default root is used only when you registered it: setup, run in
your own terminal with `AD_ROOT` set, writes it to a sealed file under the default root
(`memory/ad-roots.json`) after a yes. Any other `AD_ROOT` is ignored, with one stderr
line (at most one an hour; the stamp that rate-limits it lives in the default root's `hooks/`
folder, written by exclusive create and rename, and nothing is written when a link stands in
its place), so a root a repository points ad at can't bring its own key or verify
settings. The home folder is the account's own (the passwd entry); an environment `HOME`
inside the cwd, the project or a git work tree that doesn't hold the real home is not trusted.

**What this is, and isn't.** These checks work against accidents and naive forgery. They are no
boundary against code the agent writes and runs as your user. When an agent may run code you don't
trust, run it in its host's sandbox (Claude Code's sandbox, the other hosts' own sandboxes, a
container); ad builds no OS-level boundary.

## Starter safety policy (off by default)

`npx agent-daemon-memory safety on` (or `ad safety on`), in your own terminal,
adds a note for the agent on four kinds of catastrophic commands, in every project (the
call runs; nothing asks and nothing is stopped):

- a recursive delete of your home folder, a drive or filesystem root, or the
  project folder (`rm -rf ~`, `rm -rf /`, `Remove-Item -Recurse -Force C:\`,
  `rd /s /q %USERPROFILE%`), with `~`, `$HOME`, `%USERPROFILE%` and
  `$env:USERPROFILE` expanded;
- a force push (`--force`, `-f`, `--force-with-lease`, `+main`) to the default
  branch (`origin/HEAD`, or `main` and `master` when that isn't known); a
  feature branch gets none;
- reading `.env`, `.env.local` or `.env.*.local` with a shell command or Claude
  Code's Read tool (`.env.example`, `.env.sample` and `.env.template` are fine);
- `--no-verify` on `git commit` or `git push` (also `commit -n` and a
  `core.hooksPath` override).

In Claude Code the agent reads the note; in Codex you see a line. These are four rules in
your rules list, and `rules pause --all` pauses them with your other rules. A project's own
pause doesn't turn them off, and nothing in a repository can: the policy is yours.
`safety off` turns it off. `safety status` shows each family and other guards that check the
same commands (dcg, claude-code-safety-net), so you can keep one.

It is a gate against accidents, not a sandbox: a command hidden in a script the
agent writes, in a variable, behind `eval` or `xargs`, or run through an MCP tool
isn't seen; neither are reads that don't name the file (`grep -r KEY .`, `tar`,
`git add -A`). While the `.env` family is on, ad's hook entry in Claude Code also
covers the Read tool; `safety status` says when it does.

It is never offered: `safety on` in your own terminal turns it on at any time.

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

- **Never trusted.** Nobody accepts or vouches for a version, and nothing depends on it: the text is data to the agent, whoever wrote it.
- **Untrusted when shown.** `map_get` and every line go through the one wrapper (`packs/untrusted.mjs`): a fixed header ("repository text, not
  from the user") outside the block and never cut, origin `repo`, instruction-shaped lines withheld and counted, block markers defanged, control, format and bidi
  characters removed. The session-start line holds numbers and the five fixed section ids, no text of the doc.
- **Reading the file.** The map doc is opened without following a link (the folder, the file and its real location are checked, the
  size is capped before it is read), so a repository cannot point `docs/architecture.md` at a file elsewhere on the machine.
- **Writing.** The agent writes the doc as an ordinary file of the project, or `packs map adopt` adds the markers; no hook and no MCP tool
  writes it. `packs map adopt` never writes through a link. The index is the agent signer's derived record. An unresolved anchor fails the
  lint and refuses a wrap-up proposal.
- **Honest limits.** The seal stops a forged or copied record, not a process that has your file permissions (the Read tool can see the
  key). Accepting says you saw this text, not that it is true. Whether a section is stale is not checked yet.

## Verification

[Verification](verification.md) runs a repo's own tests, so its security rests on a few rules:

- **A pass is only as trustworthy as the repo.** Verify runs the repo's `npm test`, its test runner and its mutation
  tool: that is the repo's code under your account. The MCP tools never start it: they answer `not-run` with the exact
  commands, and the agent runs them in its own shell, where the host's permissions apply to each one. The full budget passes your other credentials through to the repo's commands.
- **No state or host variables reach the repo's commands.** `AD_*` and the agent hosts' own variables are removed from their
  environment; on the agent budget the credential-named ones are too.
- **Loosening is yours.** Turning the trust guard off needs your own terminal, no agent
  host among its ancestor processes (a PTY wrapper with `env -i` doesn't help). Environment variables can only
  tighten this setting and never grant `nonstop`.
- **git runs nothing the repo controls.** A `.gitattributes` filter or textconv driver, a hook or an attributes file
  does not run in verify's git calls.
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
hashes and skill names only: no prompt text unless you opt in with `evolve.log=snippets`, which is a loosening and needs your own terminal. `evolve.log=off` writes nothing at all. The log, the skill index and the hooks' scratch files live in the ad root, never in a
repository; they are in the packs' store list, so forget, purge, export and uninstall treat them like every other pack store. The hooks
that write it read the settings, the index and one scratch file: no SQLite, no git, no model and no network
(`test/skill-log-latency.test.mjs` checks the import graph). A skill is never created, changed or removed from this data alone.

Skills made from local evidence (the wrap-up brief's "skill evolution" block) are held to a stricter rule than other skill proposals: one
that cites an evidence cluster and carries `allowed-tools`, hooks, scripts or inline shell is refused at submit, not just flagged
(`test/evolve-refuse-powers.test.mjs`), and it must carry provenance. Gathering that evidence uses no network and no model
(`test/evolve-no-network.test.mjs` checks the import graph). Every proposal is still yours to review, apply and undo.

**Web research for skills** is opt-in (`evolve.research=web`, a loosening: your own terminal) and off by default. The plugin has no fetch code: when
you type the `skill-evolve` skill the agent fetches at most 3 pages with the host's own tool, which asks you about each one (the skill
pre-approves only the plugin's own `skills_insights`, `wrapup_brief` and `wrapup_submit`, never the fetch tool), and proposes with `sources`. What the plugin does is judge those sources, as text, at submit and again at apply:
https only, a public host name (no localhost, internal or single-label name, no address of any kind, no credentials, no query string, no
odd port), facts in the agent's own words, **no quotation over 25 words**, a check for common shell command forms (defence in depth, not a proof: fenced, indented and
HTML code, inline code and plain lines, with look-alike letters and invisible characters normalised first), every url cited in what the proposal adds, no powers, and the secret screen reads the sources like any text. Fetched text is
data: it grants nothing, and the proposal stays a draft until you review it. Turning the switch down is free and also refuses proposals already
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
- **The config list is closed.** Some files set what git, a hook runner, an agent, an editor or the shell runs
  next, without anyone running it (any depth, any case): `.gitmodules`, `.gitattributes`, hook folders (`.githooks`,
  `.git-hooks`, `.husky`, `.lefthook`, `.config/git/hooks` and the folder `core.hooksPath` names), the configs of
  husky, lefthook, pre-commit, simple-git-hooks and overcommit, `.env*`, `.mise.toml` and `mise.toml`,
  `.claude/settings*.json`, `.mcp.json`, the settings, hooks and MCP files of the other agents' folders, the `hooks`
  folder of each of them, `.vscode/tasks.json` and `.devcontainer`. Apply and in-place runs never write one: they apply the rest and
  print these as `leftOut`, with the workspace that holds them, and no flag or old recorded answer changes
  that. You copy them over by hand if you want them. `package.json`, build files and CI workflows run code too, but
  only when someone runs them: they are applied, printed as `runnable` and named first in the summary. Anything
  else is ordinary diff. Undo takes all of it back, with the file modes it had.
- **Apply asks nobody.** A run applies its own result when it ended with `--checks pass`; otherwise the result
  stays in the workspace, and `/flow:apply <run-id>`, which you type, takes it anyway (`--unproved`). Before
  the first write there is an undo point, and files you changed since the snapshot are skipped. It holds the result
  when you switched branches since the run began. The verdict is recorded by the main thread (`flows state` and
  `flows-apply` are denied to run agents), once per run, and `pass` is refused when the verify engine's own record for
  the same tree says anything else, or when the run's pointer was missing or changed at the end (then nothing
  screened its agents). Limit: with no engine record, a model misled by a prompt-injected file could still record
  a pass that isn't one. What bounds it is the undo point, the paths above, and a host ask rule for
  `flows-apply`, if you want to see every Apply first.
- **A cut-short Apply can be undone.** Its record is saved after the undo point and before the first write.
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
  - after a yes;
  - not while ad itself is installed, since ad uses the same notes, unless you
    add `--force`.
