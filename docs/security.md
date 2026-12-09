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
off` however it wraps it. A missing, malformed, linked or expired file means on.
While it is off, the hook log says `self-protect: off`, `doctor` shows a row and
each session start says so.

What the check sees: shell commands (a glob, brace or `CDPATH` that can name ad's state
is judged as naming it; a program not known to only read that names ad's state in code,
a mount or a remote path asks), and the Write, Edit and apply_patch file tools. ad's
`tool.before` entry matches those tools only, so a write made by another tool, such as
an MCP file server's `write_file`, is not routed to it: `doctor` says so. (The check
does judge such a call when a host routes it here.) A link or mount put where ad's root
(or a folder above it) is replaces it and is denied. Rules and the starter safety policy are separate
switches (see "Pause and resume" in [rules.md](rules.md#pause-and-resume)). Like the
rest of this gate, it doesn't stop code that already runs as you and edits that file.

## Starter safety policy (off by default)

`npx agent-daemon-memory@beta safety on` (or `ad safety on`), in your own terminal,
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

## Supply chain

- **The npm package:**
  - has exact dependency pins and no install scripts;
  - publishes from CI with npm provenance, only when the owner dispatches the
    release workflow.
- **Plugins** carry their server with no dependencies to install.
- **Release artifacts** come with `SHA256SUMS`.

## Backups and removal

- **Backups.** The installer backs up every file it edits before the first
  change, keeps a ledger of what it wrote, and on uninstall restores files it
  didn't otherwise touch byte for byte.
- **Your edits.** An entry you changed by hand is left alone.
- **Removing everything.** `npx agent-daemon-memory@beta uninstall --purge-data`
  also removes the notes:
  - after you type `delete my memory`;
  - not while ad itself is installed, since ad uses the same notes, unless you
    add `--force`.
