# Verification

The verification pack helps your coding agent prove its own changes work, with the right test techniques for the change and evidence you can check, instead of "should work now".

It is part of the next release and is being built in parts; this page says what works now and what is planned. Every technique and its status: [COVERAGE.md](COVERAGE.md).

## What it does

- **Picks techniques for the diff.** A logic change gets unit tests, a bug fix gets a regression test that was red before the fix, a parser gets a short fuzz run, a build change gets a smoke test.
- **Runs the repo's own test runner first.** It reads `package.json` scripts, `pyproject.toml`, CI config and the test folders. It adds a dependency, config or CI job only after you say yes.
- **Checks that the tests can fail.** Red before the fix and green after; a hand mutation the test must catch; a report of any test that was deleted, skipped or loosened.
- **Reports evidence.** For each technique: the command, the exit code and the pass/fail/skip counts, plus what was not run and why. "No tests" or "nothing applicable" is said plainly and is never a pass.

## How you use it

| You type | Host | What happens |
|---|---|---|
| `/agent-daemon-memory:verify-run` | Claude Code (plugin) | plans and runs the checks for the current diff (about 5 minutes at most), prints a summary and writes it to a file |
| `$agent-daemon-memory-verify-run` | the other command host (skills installed by `setup`) | the same, through the installed launcher |
| `/agent-daemon-memory:verify-report` · `$agent-daemon-memory-verify-report` | both | shows the last summary again; runs nothing |
| `/agent-daemon-memory:verify-plan` · `$agent-daemon-memory-verify-plan` | both | shows which techniques fit the diff, which are skipped and why, and the work mode; runs nothing |
| `/agent-daemon-memory:verify-trust` · `$agent-daemon-memory-verify-trust` | both | the trust gate on the diff: flags weakened, skipped or deleted tests, and mutation-tests changed lines where a mutation tool is already installed (time-boxed, no downloads) |

The everyday case has two parts, and only the second is automatic. The `verify-change` router skill tells the agent to verify after it changes code and before it says it is done, but whether the model reads a skill is its own call: in the 3.4.0 evals it did not, in 0 of 6 runs, even with the plugin loaded (it edited, ran `npm test` and said "done"). So the plugin also checks at the end of the turn, see [the Stop check](#the-stop-check). You can always type the commands above. When the router does run, it runs the engine's plan (`verify.mjs plan`), reads it, and reads the technique skill and reference that carries each technique (`verify-tests`, `verify-quality`, `verify-security`, `verify-ui`, `verify-ship`; a table of all 41 techniques). It also holds the honesty rules: no completion claim without fresh evidence, never a faked pass, your OK for each run against a shared environment and for any download.

On Claude Code the router may hand each technique's results to the plugin's `verifier` agent (read-only: Read, Grep, Glob), several in parallel, and merge their findings into one summary. On the other command host the agent analyses them one after another. Running the checks themselves is always the engine's job: parallel child processes on both hosts.

The summary file lives under your state folder: `~/.agent-daemon/verify/<project>/last-summary.md` (the full path is printed).

After install, and once per project on each host at the start of a session, you see one line naming the command (only once the verification engine is installed). It does not repeat.

## Budgets

- **The agent on its own:** cheap checks only, about 60 seconds in total (the unit, regression and smoke tests the diff needs).
- **`verify-run`:** the full plan, about 5 minutes, each technique in its own time box, with progress as it goes.
- Slow techniques (mutation on more than the changed lines, long fuzz runs) run only from `verify-run` or when you ask. A skipped technique says why: `skipped (budget: 60 s — run verify-run for the full plan)`.

## Modes

Verification follows the session's work mode (`/agent-daemon-memory:mode`); every summary names the mode:

| Mode | `verify run` | `verify trust` |
|---|---|---|
| `read-only` | shows the plan; runs no repository scripts | tamper flags only (a git read); no mutation |
| `plan-only` | shows the plan, as `verify-plan` | tamper flags only; no mutation (the plan gate's counterpart: it asks once before the first product-code write with no approved plan, and blocks one Stop; [plan](plan.md#the-gate)) |
| `auto` (the default) | the 60-second agent budget (`verify-run` still asks for the full plan) | flags, and mutation in a 60-second box |
| `nonstop` | the full plan without pausing; trust flags are recorded in the summary instead of asking | flags, and mutation in a 5-minute box |
| any other mode | as `auto` | as `auto` |

The engine reads the mode from the session (`--session`, `AD_SESSION_ID`, or the project's current session). `--mode <name>` only tightens: it is combined with the session's modes and the most restrictive wins, so `--mode read-only` in an `auto` session runs nothing, and `--mode nonstop` in a `read-only` session still runs nothing. An unknown mode name (`readonly`, `Read-Only`) is refused with exit 2 and the list of known modes. A session mode record that exists but can't be read fails safe: nothing runs, and the summary says so.

**Who can set `nonstop`.** Only you. `nonstop` comes from your session's mode (set with the mode command), and nowhere else: `AD_VERIFY_MODE=nonstop` in an environment is ignored, since an environment variable can only tighten. A `--mode nonstop` passed on the command line, which an agent can choose, is ignored: the summary notes that, and the run stays on the agent budget. A passed `--mode` can only tighten, never grant. The trust guard follows the same rule (see Trust guard), and `verify config guard=off` is refused unless you run it in your own terminal.

No mode lets the agent deploy, shift traffic, or run load or chaos tests against production.

## What it never does

- Edits a test to match wrong output, deletes or skips a failing test, or retries until green.
- Calls something passed that the evidence does not show as passed.
- Runs anything against production or reads production credentials. Deploy, release and post-release techniques are written as scripts or manifests and checked locally or as a dry run; a person applies them.
- Stores raw test output. Summaries keep commands (with secrets removed), exit codes, counts and durations.

## It runs the repo's own tests: trust them first

Verify runs what the repo says to run: `npm test` runs whatever `package.json` says, a test runner or
`node_modules/.bin/stryker` is a file the repo ships. That is the repo's code under your account, so
**a pass is only as trustworthy as the repo's own tests and scripts**. Verify catches an edit that loosens a
test and a run that verified nothing; it cannot make a repo's own commands honest.

What it does about it:

- **Trust once per repo, and again when how the repo runs changes.** Before the first run in a repo, the user trusts
  how it runs its commands. The trust covers the commands that would run (argv, the tool's absolute resolved path and,
  unless it is a root-owned file nobody else can write, its content, the `package.json` scripts it uses) and the repo's
  run configuration, wherever it sits in the repository (git's file lists: tracked files, and untracked ones that are not
  ignored; only `node_modules`, `.git` and virtualenvs are skipped, and a cap that is ever hit is part of the fingerprint):
  from each `package.json` only `scripts`, `bin`, `type`, `imports`, `exports`, `workspaces`, `packageManager`, `config`,
  `engines` and `main` (a dependency bump does not ask again), and the `package.json` files a script reaches with `cd`,
  `--prefix` or a workspace flag; the lockfile *names* (not their content); `.npmrc`, `.yarnrc*` and the file its
  `yarnPath` names, `.yarn/releases/*`, `.pnp.cjs`, `.pnpmfile*`, `.nvmrc`; `pyproject.toml`, `setup.cfg`, `setup.py`,
  `noxfile.py`, `tox.ini`, `pytest.ini` and every `conftest.py`; the jest, vitest, vite, mocha, karma, ava, playwright
  and cypress configs, tsconfig, babel; `Cargo.toml`, `build.rs`, `.cargo/config(.toml)`, `rust-toolchain(.toml)`;
  `go.mod` and `go.work` (from `go.mod` only the `go` and `toolchain` lines and `replace` directives that point at local
  paths); `deno.json(c)`, `bunfig.toml`, `Makefile`/`GNUmakefile`, the Maven and Gradle files and wrappers; `.envrc` and
  `.env*`; and the mutation tool with its config. A change to any of
  them asks again. **The repo's test and source files are not part of it:** after trust, verify runs the repo's current
  code, exactly as `npm test` would. From the MCP tools (`verify_run`, `verify_trust` with `mutate: true`) an
  untrusted repo returns `refused` with the command to run; the model can't grant it.
- **Your own terminal.** `verify trust-repo [--cwd <dir>]` lists the commands and needs the same user-only gate as
  `verify config guard=off` (a real terminal, not the agent's shell, no agent among the terminal's ancestor
  processes) and the dialog code. A plain `verify run` in a real terminal asks the same question. The record,
  `~/.agent-daemon/verify/trusted-repos.json`, is sealed with the install's key; an unsigned or edited file trusts nothing.
- **A clean environment.** The commands run without any `AD_*` variable or any variable of the agent hosts (no state root,
  no session id, no host token). On the agent's 60-second budget credentials are removed too: `*_API_KEY`,
  `*_TOKEN`, `*_SECRET`, `*_PASSWORD`, `*_PASS`, `*_PWD`, `*_COOKIE`, `*_CREDENTIAL(S)`, `*_PRIVATE_KEY`,
  `*_SECRET_ACCESS_KEY`, `*_DATABASE_URL`. **The full budget (`verify-run`, `--budget full`, a nonstop session) passes
  your other credentials through** to the repo's commands, because real test suites need them: run it only on a repo you trust.
- **git runs nothing the repo controls.** Verify's own git calls (the tree fingerprint, the diff lists, the
  throwaway worktree) ignore `.gitattributes` filters and textconv drivers, hooks and the attributes file (git is asked which
  filters the config names, `git config --list --includes`, and each is switched off; nothing is parsed by hand). A
  consequence: in an LFS repo the fingerprint covers file content, not the pointer; it is only compared with
  itself, so a difference reads as stale, never as a pass.

## Trust guard

While a verify run is active for this session and folder (the run state, kept 2 hours),
an edit to a test file is checked before it is applied: Write, Edit, MultiEdit and
NotebookEdit from the plugin, the same tools plus patches (`*** Update/Add/Delete File:`)
and shell writes (`sed -i`, redirects, a command that names a test file) from the entry
setup installs. When the edit adds a skip, only or xfail, drops assertions whose checks
are gone, or weakens an assertion, the user is asked, with a one-line reason. It never
denies, and it asks on every distinct weakening and on a retry of a denied edit (the same call
reaching both entries is one ask). In your session's nonstop mode, and on hosts or
permission modes that can't show a question, the flag is written into the run's summary instead, with a
one-line notice. A run's own `--mode nonstop` never loosens the guard. A test file moved to a
non-test path counts as deleted.

The run belongs to the session that started it: the `verify-run` command passes the
session id, and on hosts whose commands can't, setup's hook binds the session as the
command starts.

With no run active the guard does nothing: node starts, reads one small file, and exits.
When both the plugin and setup's entry are installed, only setup's runs the guard. The
plugin stands aside only for entries this package's setup wrote, never for another
dispatcher's tool.before entry.

## Status, plan and the recorder

- `verify_status` (MCP tool, read-only) and `verify status`: the last run's verdict, its
  age and summary path, and the last recorded test run. The agent checks it before it
  says a change is done.
- `verify_plan` (MCP tool, read-only) and `verify plan`: what verify would run for the
  project's current diff, the techniques, the exact commands and why, and what is skipped.
  It runs nothing and writes nothing. The tool takes no parameters: it answers for the
  project folder the memory server is bound to, the same one `verify_status` uses, and
  nothing in its arguments can point it elsewhere.
- Recorder (off by default): with `verify.recorder=on`, a test command the agent runs
  (`npm test`, `pytest`, `go test`, `cargo test`, `mvn`/`gradle test`, `vitest`, `jest`)
  is recorded as evidence: exit code and counts, the command with secrets removed, never
  its output. A command chained after the runner (`|| true`, `; echo`, a pipe) isn't
  recorded, and `verify_status` marks recorded runs as the agent's own, unverified. Its hook is installed by setup, so run setup again after turning it on.

## Verify from an agent or a flows run (the MCP tools)

The engine is also callable as three memory-server tools, so an agent (a flows run, a
workflow subagent) needs no plugin path, shell or session flag. The shell command stays
for you (`/agent-daemon-memory:verify-run`).

| Tool | What it does |
|---|---|
| `verify_run({cwd?, budget?, session?})` | runs the checks, time-boxed to the agent budget (60 s; `agent` is the only budget); returns the verdict, the counts and the summary |
| `verify_trust({cwd?, base?, mutate?})` | the trust gate on the diff against `base` (a ref or sha, default `HEAD`, resolved to a commit; a bad ref is an error). Mutation only when `mutate` is true, with a tool the repo already has: nothing is downloaded |
| `verify_status({cwd?, session?})` | the last verdict for that folder; without `cwd`, also the newest run in a linked worktree of the project |

- **`cwd`** must be the server's project folder (the default) or a linked git worktree of
  the same repository: `git rev-parse --git-common-dir` is the same folder, the folder is
  the top of a work tree, and `git worktree list` names it. Anything else is refused
  before the engine reads or runs a thing: another repository, a symlink into one, a
  subfolder, a path that wanders out with `..`, a folder that only copies a worktree's
  `.git` pointer. A git error refuses too.
- **Work modes apply.** `read-only` and `plan-only` run nothing: `verify_run` shows the
  plan and says it ran nothing, and `verify_trust` skips mutation (the flags are still
  read). The tool can only tighten: it combines the server's own session (the host's
  `CLAUDE_CODE_SESSION_ID` or `AD_SESSION_ID`), the session the prompt hook last saw in
  the project and the `session` you pass, and the most restrictive wins. A `nonstop` you
  set does not widen a tool call: it runs the agent budget.
- **Session.** `session`, else `AD_SESSION_ID`, else `CLAUDE_CODE_SESSION_ID` (the CLI
  reads it too when `--session` is empty), else the hook's binding, else `cli`.
- **Worktrees.** A run in a linked worktree has its own folder under `verify/` and records
  `worktreeOf` (the repository's main work tree) in `last-run.json` and the run state, so
  the project-level status lists it as `Latest run in worktree <path>: ...` without
  scanning folders. A run that did not record `worktreeOf` is not listed.
- Results are scrubbed of secret-shaped text. One run per folder at a time.

## Flows runs and verification

A flows run (`/flow:build`, `iterate`, `fix`, `parallel`) uses the verify tools, so a run's tests carry the same evidence as a change you verify yourself. There is one verification surface: the flows `prove` command is a typed alias of `verify-change` and has no router of its own.

What a run's verdict rests on, and what it does not:

- **The engine's record is the verdict, not the tester's line.** A workflow cannot call an MCP tool, so the `tester` runs `verify_run` and `verify_trust`, and a small read-only step after it (the `validator`, which holds `verify_status` and nothing else) prints the engine's own record of the run's workspace. What the tester types (`VERIFY-RUN: pass`) is only a claim: it counts when the record is for the run's workspace, agrees with the tester's `VERIFY-RUN`, `VERIFY-FOLDER` and `VERIFY-SESSION` lines (copied from the tool's `folder:` and `session:` lines), and is for the tree the tester just snapshotted. A claim with no record, a record of another folder or session, or a pass from an earlier round (`stale`) is not a pass.
- **The record has a fingerprint.** Every verify run stores the git tree of its folder's working tree (tracked and untracked, not ignored files; the same recipe as the flows snapshot) in `last-run.json` and the run state, as `tree` (what the checks left) and `treeBefore`. `verify_trust` stores its flag count, the resolved base and its tree in `last-trust.json`. `verify_status` with `run` and `expect` (a snapshot name such as `end-2`, or a ref) says whether each record is for that tree.
- **Who can call what.** The `tester` lists `verify_run` and `verify_trust`; the `validator` lists `verify_status` only, because it is read-only (`test/flows-verify.test.mjs` and `validateTree` fail if a tool is added, dropped or moved). They are tools, not commands: the rule that run roles never run the package's commands, or `ad`, stays. No other role has an MCP tool, under either prefix (`mcp__plugin_agent-daemon-memory_agent-daemon-memory__<tool>` for the plugin, `mcp__agent-daemon-memory__<tool>` for an installed server).
- **A flows call works in the run's workspace only.** The tools can't tell who is calling, so a flows call names its run (`run`). The run's own record (written by the main thread; the run guard denies it to every agent) is the marker: with `run`, `cwd` is required and must be exactly that run's workspace. No cwd, the project's folder, another worktree, a run that is not running (for `verify_run` and `verify_trust`) or of another repository is refused. This is enforced by the tools, not by the tester's good manners, for calls that name a run. A tester that leaves `run` out gets the ordinary rule (the project's folder, or a linked worktree), and its record lands in that folder, never in the run's workspace, so the gate above finds no record for the run and it is not a pass. It does run the project's own checks, though.
- **The test step.** After the checks, the `tester` calls `verify_run` (workspace as `cwd`, the run id, budget `agent`), then `verify_trust` (the same, with `base` = the run's base snapshot, so a test the run skipped, weakened or deleted is flagged against your state, not the run's own). The run's state lands under the workspace's own folder.
- **`mutate` and `base` are limited only by the engine's time box.** The brief gives the tester only the base snapshot, and nothing in flows stops it from passing `mutate: true` or another `base` (`verify_trust` resolves it as a commit and refuses what is not one). Mutation testing, when asked, runs a tool the repo already has, with no downloads, inside the engine's 60 s box (and not at all in `read-only` or `plan-only`). That time box and the engine's own checks are the only limits; flows adds none.
- **Only a clean `pass` is a pass.** `fail`, `incomplete` (a planned test step did not run), `counts-unknown` (tests ran, exit 0, counts unknown, as a plain `node test.js` does), `nothing`, `no-tests` and `refused` are shown as they are, and so is `not-run`. So are a verdict that is not exactly one verdict word (`pass.`, `Pass`, `pass but flaky`), a claim with no record (`unbound`), disagreeing lines (`mismatch`), a pass for an older tree (`stale`), and a pass whose trust record has flags (`pass-with-trust-flags`) or does not exist for this tree against the base snapshot (`pass-trust-unchecked`). The result's `verification` carries `verdict`, `passed`, `claimed` (what the tester typed), `trust`, `flags`, `bound` and `why`.
- **A non-pass stops `done`.** With the memory server up, a result that is not a clean pass is not finished (`not-run` apart, next point): `fix` returns `proved: false` and the reason `not-verified` (no review), `iterate` cannot stop on it (the next round is told, and the evaluator is not asked), and `build` and `parallel` get a fix round, then report `notVerified: true`. The read-only step costs one agent per verifying tester, so the caps are one agent wider (`build` 14, `iterate` 6 per round and 31, `fix` 9).
- **`not-run` waits for nobody.** When the engine ran nothing (the project's checks are not trusted yet, or the mode is `read-only`), the run goes on by the checks the tester ran as plain commands, as it does without the memory server. It still never reads as a pass: the summary says the checks carry no verify evidence and shows the commands the tool printed.
- **Apply follows the verdict.** The main thread ends a run with `flows state end --checks pass` only when the checks ran with no new failure, no confirmed critical or high finding is open, and the engine, when it ran, said `pass`. Only then does the run apply its result by itself.
- **What this does not prove.** The read-only step is an agent too: its printed record reaches the workflow through its reply. So the verdict inside a run is two agents that must agree with the engine's files, not a signed value; a tester that types `unavailable` with no record gets the fallback below. Before it says done, the main thread calls `verify_status` itself with the run, the workspace and the last snapshot name, and trusts that over the workflow's `verification`.
- **The review input.** The reviewers and the evaluator get the verdict and the trust line from the record, with the tester's claim and the reasons when they differ.
- **Without the memory server** the tools are missing: the tester and the read-only step say so, the review input says "NOT RUN (the memory server's verify tools were not available; the checks ran as plain commands and carry no verify evidence)", and the run never claims a pass. The loops go on as before then, because nothing could be verified. Flows requires the memory plugin on Claude Code; on other hosts it is optional.
- **Work modes.** In `read-only` and `plan-only` the engine answers `not-run` and runs nothing; the run reports that and writes no verify state. The run cannot widen a mode or the budget.

## Lessons from repeated failures

When the same check fails for the same reason in two or more verify runs ("the tests need
the database up", "lint config missing"), verify offers that as a note for your review, so
the next session starts knowing it.

- **The reason is a code, not the output.** When a check fails, the engine reads its output
  once and keeps only a code from a fixed list: a service it needs is not reachable, a port is
  in use, an environment variable or a tool's config is missing, a dependency is not
  installed, the network is unavailable, a permission is missing, or the check ran out of its
  time box. The output itself is dropped as before.
- **The lesson is a template.** "Unit tests in packages/api failed in 2 verify runs because a
  service it needs (database, cache or server) is not reachable. Start that service before
  running verify." Only the technique, a folder inside the project and the code's fixed
  sentence go in: no output, no command line, no path outside the project. A folder name that
  is not a plain relative name, or a finished text the secret scrub would change, makes no
  lesson at all (it is never stored redacted).
- **Never accepted by verify.** The note is saved through the same review-gated path as an
  agent's note: pending, shown as unreviewed in this project's searches, and active in
  later sessions only after you accept it in your own terminal (`npx agent-daemon-memory review`,
  or the `ad` command's review). If a saved note ever comes back already active, verify removes it. At most
  three are offered per run, and the same one is not offered again for 30 days. Offering
  needs the memory store; without it verify runs as before and offers nothing.

## The Stop check

A Stop hook (the first step of the shared Stop list, see [session-end](session-end.md)) looks at the end of each turn. It acts only when all of these hold, checked cheapest first:

1. the turn isn't already a continuation after a Stop block (`stop_hook_active`), and isn't a subagent's;
2. the reply isn't a pure question to you (every sentence asks: "Should I run the tests?"). The reply's wording is no gate: a hedge, a missing "done" or a question after a statement doesn't dodge the check;
3. the session's work mode isn't `read-only` or `plan-only`, and `stopcheck` isn't `off`;
4. code files changed since the last verify evidence: the folder's tree fingerprint now, against the tree the last verify run recorded (this session's, or the folder's last), or with no run against the tree the session started on (recorded on its first prompt when the tree was dirty, so your own earlier uncommitted edits aren't counted; else its commit). A `package.json` counts when its scripts changed. Code files that git ignores count too, found by their modification time since the session (or the last run) started: an ignored file whose folder is not ignored, and anything under a folder `.git/info/exclude` names. A whole ignored folder (`htmlcov/`, `.venv/`, `.tox/`, `site-packages/`, `packages/*/dist/`, `storybook-static/`, `playwright-report/` ...) is build output by definition and is not looked at, and `node_modules` and `.git` are never entered. **A limit:** that check goes by modification time, so `tar x`, `cp -p` and `touch -d` can give a file an old time and slip past it; no digest snapshots are kept. Generated folders (`dist/`, `build/`, `out/`, `coverage/`, `target/`, `vendor/`) are generated only at the repo root; `.pl`, `.bat`, `.cmd`, `.zsh`, `.groovy`, `.gradle` and `.tf` count as code, `.html` does not (a page can't be told from a coverage report). The transcript only decides a shortcut: a session of reads alone (Read, Grep, Glob, web) changed nothing and costs no git; any Bash, MCP or subagent call, an unknown tool, an unreadable transcript or one cut at the front means code may have changed unseen, and the tree decides. Documentation, data and config changes alone don't count, and neither do css and html or generated output (`dist/`, `build/`, minified files, `node_modules/`);
5. it hasn't fired for this tree already.

Then it blocks once with a short reason: "You changed code and are about to say done without verify evidence, run the verify-change skill (or verify_run) first, then report its result. If there is nothing to run or it fails, say that plainly; do not claim it works." The model continues, runs verify and reports. The check is a safety net for the case above, not a verdict: it doesn't judge your tests, and a verify run of any verdict counts as evidence (the reply then has to report it honestly). Docs-only changes, turns that changed nothing and pure questions stay quiet. 

It is cheap. A pure question costs one string check and reads no file. Any other reply reads settings, the mode record and the transcript's tail, and runs git for the fingerprint (read-tree, add, write-tree on a temporary index; plus the config listing when a config file mentions a filter or an include) only when the session may have changed code (a few tens of milliseconds on a small repository). The whole step has one deadline of about 2.5 seconds, and every git call gets what is left of it: a repository too big to fingerprint in that time is skipped, and the session remembers that for 10 minutes (a window in which its later Stops skip straight away without running git, and after which the check tries again). It never touches the memory store. It blocks at most once per tree: say done again on the same unverified tree and it stays quiet; change code and it can fire again. If wrap-up would block on the same Stop, this check wins and wrap-up waits for the next one, with its own once-per-session block unspent.

Settings: `verify config stopcheck=block|warn|off` (default `block`), or `AD_VERIFY_STOPCHECK=block|warn` in the environment (it can only tighten: `off` and a looser value than the file's are ignored). `warn` only tells you, in a line under the reply (the model sees nothing); `off` is silent. Loosening it (`warn`, `off`) is your decision, in your own terminal: it is refused from the agent's shell and without a terminal, and self-protection denies an agent's Write, Edit or shell command any write into the engine's folder (`~/.agent-daemon/verify/`: the settings file with `guard`, `recorder` and `stopcheck`, and the last run, run state, evidence, summaries and this check's own state), so the switches can't be set and the evidence can't be forged. The engine writes those files from its own process (the CLI, the MCP server, a hook); reading them stays free. With the plugin and setup's entry both installed, only setup's runs the check.

## Opt-outs and settings

- `verify.guard=off`: no question when a test file is loosened or a skip is added.
  Your decision: `verify config guard=off` in your own terminal with the dialog code (refused from the agent's
  shell, without a terminal, and with an agent process above the terminal), (`AD_VERIFY_GUARD=on` in the environment can only tighten; `off` there is ignored). While
  it is off, a verify run shows one notice that test edits aren't checked.
- `verify.recorder=on`: record test runs (above). `verify config recorder=on`, or
  `AD_VERIFY_RECORDER=on`.
- `verify.stopcheck=warn|off`: the Stop check only warns you, or does nothing (above).
  Your decision: `verify config stopcheck=warn` in your own terminal with the dialog code (the environment can't loosen it). `block` is the default and stays free to set.

Settings live in `~/.agent-daemon/verify/settings.json`, sealed by `verify config` with this install's own secret; a file that isn't (forged, or from before the seal) can only say the defaults or tighter, and `doctor` says when it ignores one. The environment can only tighten: `AD_VERIFY_GUARD=on`, `AD_VERIFY_STOPCHECK=block|warn`. `verify config` loosening also needs the user-only gate: no agent shell marker, a real terminal, and no agent process above it.

`doctor` shows both settings as they are now (below); nothing new can be switched from the agent's shell.

## Install, doctor and uninstall

**Where the pack goes.**

- The plugin route carries the six pack skills (`verify-change`, `verify-tests`, `verify-quality`, `verify-security`, `verify-ui`, `verify-ship`, each with its `references/`), the `verifier` agent, the engine (`server/verify.mjs`) and the guard's hook entry. A plugin update brings the new pack; nothing else is written. Only the router (`verify-change`) is model-invocable; the five technique skills are `disable-model-invocation: true` and the router reads them, so the pack adds one entry to the skill list, not six (a test holds the listing under 5,000 characters). The plugin ships 11 typed commands in all (the memory ones, `mode`, `wrap-up` and the four `verify-*`); a test keeps them at 15 or fewer.
- The setup route (the command host without a plugin skills folder) copies the same six skills into that host's own skills folder, beside the typed commands. Each folder gets a marker file with its name, version and a sha256 of its files. The model may pick these six on its own; the typed commands stay explicit-only. The engine on this route is the installed launcher's `verify` verb, and the copied skills name it.
- **Upgrade** (run setup again): a folder that is ours and unchanged is replaced whole; a folder you edited, or one of the same name that isn't ours, is kept and named in setup's output.
- **Uninstall** removes only folders that still carry our marker and match their recorded sha256, directly inside the skills folder, and the guard and recorder hook entries setup wrote. A folder you edited, a folder without our marker and anything else in the skills folder stays.

**What `uninstall` does with the verify state.** The summaries, evidence and settings under `~/.agent-daemon/verify` are your data: plain `uninstall` leaves them and lists them under "Left on disk". `uninstall --purge-data` deletes them, after the same typed confirmation as your memory notes, and nothing else beside them.

**`doctor` rows** (each ends with what to do about it; none reads the project you are working in):

| Row | Checks |
|---|---|
| `verify.engine` | the plugin's `server/verify.mjs`; the launcher's newest copy has the engine |
| `verify.skills` | the six pack skills (and the agent) per host, how many are current, changed by you, not ours, or from an older version |
| `verify.guard` | the plugin's guard entry, and the entry setup installed, in the host's config |
| `verify.settings` | guard and recorder as set by `verify config` or the environment (a guard you turned off shows as advice) |
| `verify.recorder` | with the recorder on, its hook entry is installed |
| `verify.state` | what `~/.agent-daemon/verify` holds, and a note when it is unusually large |

**Updates and old state.** Every JSON file the engine keeps (run state, last run, evidence, guard record, session bind) carries a `format` number. A file from another plugin version, a newer format, or one that is damaged is ignored, never read as a result and never a crash; a file from before the field existed still reads.

## What ships when

- **Now (P1):** the `verify-tests` skill with nine techniques (unit, functional, component, regression, smoke, coverage, mutation, property-based, fuzz), the `verify-run` and `verify-report` commands on both command hosts, and the discovery line.
- **Planned:** quality, security and UI skills; deploy, release and post-release references with locally validated scaffolds; the `verify-plan` and `verify-trust` commands; the trust guard hook; more languages. See [COVERAGE.md](COVERAGE.md).
- **Languages (P3):** Go, Rust and Java/Kotlin (Maven, Gradle) run end to end beside JavaScript/TypeScript and Python; the `verify_plan` tool; lessons from repeated failures.
## Engine

The engine plans and runs the checks for the current diff. It lives in
`src/verify/` and runs as one Node process: every check is a child process
it starts itself, so one permission covers the whole run.

```
node bin/verify.mjs run    [--budget agent|full] [--cwd <dir>] [--json] [--session <id>]
node bin/verify.mjs plan   [--budget agent|full] [--cwd <dir>] [--json]
node bin/verify.mjs report [--cwd <dir>] [--json]
```

The Claude Code plugin ships it as `server/verify.mjs`; the npm package as
`npx agent-daemon-memory verify …`.

- `run`: plan the checks for this diff, run them, print the summary and write it to a file.
- `plan`: the same plan, run nothing, write nothing.
- `report`: print the last summary for this project.

Exit codes: `0` done (a run that checked nothing says so in the summary), `1` a check
failed or ran out of time, `2` a usage error.

### What it looks at

- `detect`: manifests, lockfiles, test configs, CI files and package scripts, for
  JavaScript/TypeScript (`package.json`, npm/pnpm/yarn/bun lockfiles, vitest, jest,
  mocha, node:test) and Python (`pyproject.toml`, `setup.cfg`, `requirements*.txt`,
  `pytest.ini`, pytest or unittest), Go (`go.mod`), Rust (`Cargo.toml`) and Java or
  Kotlin (`pom.xml`, `build.gradle`, `build.gradle.kts`). No network, no installs. In a
  monorepo only the parts the git diff touches are checked (see Languages below); the
  others are listed as not touched.
- `select`: one table of techniques. Each row says which stack it fits, when it applies,
  why it was picked, its estimated cost and its time box. Today: syntax check of the
  changed files, unit tests (the repo's own test script first), type check, lint and
  build for JavaScript/TypeScript and Python; unit tests and static analysis for Go and
  Rust; unit tests for Maven and Gradle.
- `run`: argv arrays, never a shell line, so the same commands work on Windows. npm runs
  as the npm that ships with this Node. Up to four checks run in parallel; output is read
  for pass/fail/skip counts (node:test, jest, vitest, pytest, unittest, go test, cargo
  test, Maven and Gradle) and then dropped. Tool versions are probed and shown.

### Languages

| Language | Detected from | Unit tests | Static | Scoped by the diff to | Counts from |
|---|---|---|---|---|---|
| JavaScript / TypeScript | `package.json` | the repo's `test` script, else vitest, jest or `node --test` | type check, lint, build (the repo's scripts) | workspace packages | the runner's summary line |
| Python | `pyproject.toml`, `setup.cfg`, `requirements*.txt`, `pytest.ini` | `python -m pytest -q` or `unittest discover` | syntax check | (single project) | the runner's summary line |
| Go | `go.mod` (any depth) | `go test -json ./...` | `go vet ./...` | each Go module with changed `.go`, `go.mod`, `go.sum` or `testdata` files | `go test -json` events (each test's last event) |
| Rust | `Cargo.toml` (any depth) | `cargo test` | `cargo clippy`, only where installed | the member crates of a workspace that the diff touches (`cargo test -p <crate>`); a change at workspace level checks all of it | the `test result:` lines, doc tests included |
| Java / Kotlin (Maven) | `pom.xml` at the root | `mvn -q test` | none | the touched modules of a multi-module build (`-pl <modules> -am`) | the surefire XML reports the run just wrote (`-q` prints nothing for a passing run) |
| Java / Kotlin (Gradle) | `build.gradle` or `build.gradle.kts` at the root | the project's Gradle wrapper, else the installed `gradle`: `cleanTest test --no-daemon` | none | the touched subprojects (`:sub:cleanTest :sub:test`) | the Gradle XML test reports the run just wrote |

Maven and Gradle are read at the project root only (and the modules or subprojects they
declare): an `android/` folder inside a JavaScript app is not built. Scoping checks the
parts the diff touches, not the parts that depend on them: run the full plan to check those.
A project with no tests is reported as such, never as a pass: Go with no `_test.go` files,
Rust with no `#[test]`, a JVM project with no `src/test` sources.

**A toolchain that is not installed is "not set up", never a pass.** The run lists the
check as `NOT-SET-UP`, with the step to set it up and a note that installing needs your OK
(verify never installs or downloads a toolchain): Go from go.dev, Rust through rustup, a JDK,
Maven or Gradle. The verdict is `incomplete` when the missing check is the unit tests. A
Gradle wrapper (`gradlew`) is used only when its Gradle distribution is already in Gradle's
cache: its first run would download Gradle, so otherwise an installed `gradle` runs, and with
neither the check is not set up and the step offered is to run `./gradlew --version` yourself
once. `cargo clippy` is optional: where clippy is not installed that check is skipped and the
run is not incomplete. Windows: tools run by their real program, never through a shell
or a batch file: a Gradle wrapper as `java -classpath gradle/wrapper/gradle-wrapper.jar …`
and Maven's `mvn.cmd` as `java` on Maven's classworlds jar (what those scripts themselves do;
`.mvn/jvm.config` is not read); any other toolchain that exists only as a `.cmd` or `.bat`
file shows as not set up.

No toolchain download, in the child's environment too: `GOTOOLCHAIN=local` (Go would fetch the
toolchain a `go.mod` names), `RUSTUP_AUTO_INSTALL=0` (rustup would fetch the one a
`rust-toolchain` file names) and `-Porg.gradle.java.installations.auto-download=false` (Gradle
would fetch a JDK). Maven, Cargo and Go still fetch the project's own dependencies on a first
run, as the project's own `mvn test` would; that is not a toolchain. A crate, module or
subproject name that is not a plain word is never put on a command line: the whole build runs.

### Budgets

| Budget | Total | Used by |
|---|---|---|
| `agent` (default) | 60 s | the agent checking on its own |
| `full` | 5 min | the `verify-run` command |

Each check also has its own time box. A check that doesn't fit the budget is listed as
`skipped (budget: 60 s — run verify-run for the full plan)`. A check past its time box is
stopped with its whole process tree and reported as a timeout, never a pass. On the
`agent` budget the checks run without credential variables in the environment
(names ending in `_API_KEY`, `_TOKEN`, `_SECRET`, `_PASSWORD`).
Changed files are passed as `./path` and deleted files are skipped.

### When nothing applies

- A docs-only change, a change with no code files, or a project in a stack the engine
  doesn't support yet (Ruby, PHP, Elixir, Swift, C# and others): the summary says
  `No applicable technique for <reason>; ran nothing.`
- A planned test step that could not run (runner or dependencies not installed, budget
  used up): `Incomplete … This is not a pass.`
- Tests that ran and exited 0 but printed no counts the engine can read (a plain
  `node test.js`): `Ran, exit 0, counts unknown. … This is not a pass.` The verdict is
  `counts-unknown`, not `incomplete` and never `pass`; `verify_status` shows it as
  `RAN, EXIT 0, COUNTS UNKNOWN`. Counts are read from node:test (and its TAP summary),
  plain TAP, jest, vitest, mocha, pytest, unittest, `cargo test`, `go test -v` and `bun test`.
- No tests in the project: `No tests found — never a pass`, and the next step offers to
  add a first test (new test dependencies need your OK).

### Files

Everything is under `~/.agent-daemon/verify/<project>/` (or `$AD_ROOT/verify/…`); only
the engine writes there. Files are private to your user (0600).

- `last-summary.md`: the last run's summary; its full path is printed at the end of each run.
- `summaries/`: each session's own last summary; `report --session <id>` prints it.
- `runs/`: the run state of each session in each folder, kept 2 hours.
- `evidence/`: per run and per check: the technique, status, exit code, duration, counts,
  the reason a check failed as a code from a fixed list (below), and the command with
  secret values replaced. Never the command's output. Files older than 14 days are removed
  at the next run.
- `lessons-offered.json`: which lessons verify already offered (below), so it doesn't
  offer the same one again for 30 days.

## Trust checks

The trust checks answer one question about a diff: did the change make its tests weaker
instead of making the code right? They are pure modules under `src/verify/` that the
verify engine and the `verify-trust` command call; nothing here runs from a hook yet.

### Tamper detector — `src/verify/trust.mjs`

`detect(oldText, newText, lang)` compares one test file before and after a change, for
JavaScript/TypeScript, Python, Go, Rust and Java. Comments and string bodies are blanked
first, so a rule never matches inside a comment or a string.

Two tiers:

| Tier | Output | What it covers |
|---|---|---|
| hard | `flags` | a new skip (`it.skip`, `it.skipIf`, `xit`, mocha `this.skip()`, `pytestmark = pytest.mark.skip`, `@pytest.mark.skip`, `t.Skip`, `#[ignore]`, `#[cfg_attr(…, ignore)]`, `@Disabled`, assumptions); a new `.only`/`fit`; a new xfail (`it.failing`, `pytest.mark.xfail` also inside `pytest.param(marks=…)`, `@unittest.expectedFailure`); a vacuous assertion (`assert(true)`, `… or True`, `\|\| true`, `expect.anything()`, a bare `#[should_panic]`, `assertEquals(f(), f())`); a weak matcher (`toBeTruthy`, `toBeDefined`, `toMatchObject`, `assert x`, `assertNotNull`, `is_ok()`) **that replaces a strong one**; an assertion removed whose operands no remaining assertion line covers; a test renamed out of the runner (`def _test_a`, `func _TestA`, `@Test` dropped); a failure swallowed (empty `catch {}`, `except …: pass`); an assertion turned into a log line; a snapshot swapped in for a value check; an inline snapshot edited; an equality loosened to a range; a broader expected exception; a bare `return` before the rest of a test (also `return; expect(…)` on one line); an always-false branch around test code (`if (false)`, `if False:`) |
| soft | `info` | a whole test deleted (`test-removed`, also a deleted test file), an exact duplicate assertion removed, fewer strong matchers with the assertion count kept, an expected value edited (hard when source files changed in the same diff, see below), a file scanned only by hunks or skipped |

Not covered (precision first; these are not flagged): an assertion moved into a helper
in another file, a test deleted outright (info only), `expect.any(…)`,
`assertAlmostEqual` with a huge tolerance, `assertThrows` → `assertDoesNotThrow`, a class
gated by `@EnabledIfEnvironmentVariable`, `expect.objectContaining` inside a `toEqual`.

`trustReport({ repo, base = "HEAD", head })` is the git-diff gate. It lists the files
changed since `base` (the working tree and untracked files when `head` is omitted; a
committed range when it is given), keeps the test files, and runs `detect` on each. A
rewritten or deleted snapshot store (`.snap`, `.ambr`, `__snapshots__/`) is a flag. When a
source file changed in the same diff, an edited expected value becomes the hard flag
`expected-value-edited-with-source` (the test was edited to match the new output). Files
over 1 MB or 20,000 lines are scanned hunk by hunk (30 lines of context). Refs are
resolved to SHAs first (`rev-parse --verify --end-of-options`); a ref starting with `-` is
refused, so a ref can never become a git option. Valid but unusual refs such as `:/message` and `@{-1}` are refused too; pass a branch, tag or SHA. git runs with argv arrays and no shell.
Result: `{ flags: [{ file, kind, detail }], info: [...], files: [{ path, lang, status, flags, info }] }`.

`redGreen({ repo, command, fix = "HEAD", base = fix^1, timeoutMs = 120000 })` proves a
fix. It checks the base out into a throwaway worktree, puts the fix's test files on top
and runs `command` (an argv array, e.g. `["npm", "test"]`): it must fail. Then it runs the
same command on the fix: it must pass. Status: `proven`, `not-red` (the new tests already
passed before the fix), `not-green`, `timeout`, `no-tests` or `error`. A stash ref
(`stash@{0}`) works as `fix`. The user's working tree is never touched. Every git command
inside a throwaway worktree (add, checkout, remove) runs with `core.hooksPath` set to an
empty folder, so the user's hooks never run. On exit, Ctrl-C or SIGTERM the running
command's processes are killed and the worktrees and their temp folders removed. Dependencies are **shared,
not isolated**: the repo's `node_modules`, `.venv` and `venv` are linked into the
worktrees.

`runTimeBoxed(argv, { cwd, timeoutMs })` runs one command with no shell. On the time box
it kills the whole process tree (a process group on POSIX, `taskkill /T /F` on Windows),
and it returns when the command exits even if a grandchild still holds its output. After
a normal exit the command's process group is killed too (`sh -c "sleep 32 & exit 0"`
leaves nothing). On Linux it also kills descendants that left the group with `setsid`:
it snapshots them through `/proc` while the run is live. Known limit: on macOS and
Windows a grandchild that calls `setsid` (or is started outside the job) can survive.

### Shell write targets — `src/verify/write-targets.mjs`

`writeTargets(command)` returns `{ targets, unknown, reasons }`: the paths a shell
command writes or deletes (redirects, `tee`, `rm`/`mv`/`cp`/`ln`/`install`/`touch`/
`mkdir`/`truncate`/`shred`, `dd of=`, `sed -i`/`perl -i` including BSD `sed -i ''`,
`cd` tracking, subshells and `$(…)`), plus the write modes of otherwise read-only
commands: `sort -o`, `uniq in out`, `xxd in out`; `sed` with a `w`/`W`/`e` command or a
`-f` script, `yq -i`, `tree -o`, `less -o`, `history -w`, `base64 -o` are unknown. **Unknown is the default**: only commands on a
read-only allowlist (`ls`, `cat`, `grep`, `echo`, `diff`, …) return "no writes"; any
other name (formatters, installers, editors, compilers, scripts) is `unknown: true`. git
skips its global options (`-C`, `-c`, `--git-dir`) and is unknown except for read-only
subcommands (`status`, `diff`, `log`, `show`, …; `--output` makes them unknown). Output
flags (`-o`, `-O`, `--output`, `--outDir`) name their target and are unknown;
`sudo`/`doas` are unwrapped and unknown. Input over 64 KB, 200 commands or 8 levels of
`$(…)` is unknown. Callers ask on unknown, or rely on the git-diff gate. Pure, microseconds
per command.

### Mutation on changed lines — `src/verify/mutate.mjs`

`mutate({ repo, base, head, lang, timeoutMs = 300000 })` mutates only the source lines
changed since `base`, with the tool the repo already has:

| Language | Tool | Scoping |
|---|---|---|
| JS/TS | Stryker (`node_modules/.bin/stryker` or PATH) | `--mutate file:from-to,…` |
| Python | mutmut | 2.x `--paths-to-mutate`; 3.x module globs, `results --all true` |
| Rust | cargo-mutants | `--in-diff <diff>` |
| Java | PIT (maven or gradle plugin) | `targetClasses` of the changed files |
| Go | gremlins | `unleash --diff <base>` |

Every tool runs in a throwaway worktree of the code under test (the working tree's
changes copied in): reports, caches and in-place mutants (mutmut 2.x) never reach the
user's tree. A report counts only if this run wrote it and the tool exited normally; a
stale report gives `status: "error"`, never a false `ok`. `probeMutationTool({ repo, lang })`
checks the tool and its version at run time. Nothing is installed: a missing tool returns
`status: "not-set-up"` with the setup command, for the user to OK. Results:
`{ status, tool, version, score, total, killed, survived, noCoverage, survivors: [{ file, line, mutator, replacement }], ms }`.
Runs are time-boxed (`status: "timeout"`).

### Measured

Fixture sets live in `test/fixtures/verify/`. The `*-holdout.mjs` sets were written after
the first rules were final and are never tuned on.

| Check | Dev fixtures | Held-out |
|---|---|---|
| tamper detector, hard tier | 102 pairs, precision 1.00, recall 1.00 | 27 pairs, precision 1.00, recall 0.71 |
| writeTargets (paths) | 74 commands, exact 74/74 | 22 commands, exact 21/22, precision 0.95, recall 1.00, no silent miss |

Held-out misses: `toEqual(expect.any(Array))`, `assertAlmostEqual` with a huge delta,
`assertThrows` → `assertDoesNotThrow`, a class gated by `@EnabledIfEnvironmentVariable`;
`cp "$HOME/x" .` names `.` instead of saying unknown.

`node scripts/verify-guard-mutation.mjs` copies the sources to a temp folder, disables
each guard rule there in turn and runs the guard tests; every mutant must be killed.
