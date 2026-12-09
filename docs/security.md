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
- passwords assigned to a secret-looking name.

`ad memory scan` checks older notes once. `ad memory redact <table>:<id>` replaces
what looks like a key in one row, from your own terminal, after you type the row.

## No network, no telemetry

- **No network.** The server speaks MCP over stdio to the agent that started
  it. It opens no port and sends nothing anywhere. In full ad, only the session
  digest's LLM fallback sends anything (transcript excerpts, to a model), and
  only if you turn it on.
- **No telemetry.** `ad memory report --share` prints numbers for you to copy;
  it sends nothing.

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
  `status`: a `.gitattributes` that arrived in a patch can name a filter the user configured for their own
  files. What remains: the user's own tree is read with their configuration as it is, and a run agent's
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
  git, a hook runner or the shell runs next. If a run changes one, Apply writes nothing and prints them as
  `needsConfirm`. The user's yes is its own recorded answer, `run.answer.confirmConfig` (the exact sorted
  list and its hash, written by `flows state answer --choice apply --confirm-path <p>`, main thread only);
  Apply honours it only when it equals the current list exactly, and no command-line flag counts. Anything
  outside this list (a build file, a CI workflow, a package script) is ordinary diff the user reads.
- **In-place runs (the second host).** `flows inplace` refuses a `.git` component at any depth. `undo` before `end`
  leaves each changed file as it is (there is no recorded post-run state to tell the run's bytes from your
  later edits); run `flows inplace end --id <id>` first to record them, then undo. When that host can't make
  the workspace, it asks again, naming the files, before falling back to in place: the earlier yes to the
  run does not carry over.
- **`flows context` names nothing from the repository.** `branch:` is `none|ok|hidden`, `bound:` shows
  a short hash of each bound skill's name, `repo-skills:` a count: a branch or skill name is text the
  repository's author chose and the model would read.
- **`flows second-opinion run`** reads its diff and lens only from a real file in a real meta folder
  (`.flows-meta` or `meta`, resolved through links), and the guard denies the main thread's
  second-opinion and pointer-check lines unless they have exactly the named flags with each path quoted once.
- **Allow rules are not a boundary.** `flows allow` rules hold a `*` where a run id or SHA goes, and a
  host's `*` also matches `..` and extra flags. The rules for the plugin's own files name its absolute
  path (re-run `flows allow --write` after a plugin update), and the guard denies, for the main thread
  too, a `..` step in a flows path and, while a run is live, in a `git -C` folder, and `git apply
  --unsafe-paths`. Without a recorded plugin path those two rules are left out, not widened.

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
- **Removing everything.** `npx agent-daemon-memory@beta uninstall --purge-data`
  also removes the notes:
  - after you type `delete my memory`;
  - not while ad itself is installed, since ad uses the same notes, unless you
    add `--force`.
