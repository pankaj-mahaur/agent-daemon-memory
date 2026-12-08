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

You don't have to type anything for the everyday case: the `verify-tests` skill tells the agent to verify after it changes code and before it says it is done.

The summary file lives under your state folder: `~/.agent-daemon/verify/<project>/last-summary.md` (the full path is printed).

After install, and once per project on each host at the start of a session, you see one line naming the command (only once the verification engine is installed). It does not repeat.

## Budgets

- **The agent on its own:** cheap checks only, about 60 seconds in total (the unit, regression and smoke tests the diff needs).
- **`verify-run`:** the full plan, about 5 minutes, each technique in its own time box, with progress as it goes.
- Slow techniques (mutation on more than the changed lines, long fuzz runs) run only from `verify-run` or when you ask. A skipped technique says why: `skipped (budget: 60 s — run verify-run for the full plan)`.

## Modes

When the plugin's modes ship, verification follows them:

- `read-only`: plans only; runs no repository scripts.
- `plan-only`: the plan with reasons, nothing run.
- `auto` (the default): the 60-second agent budget.
- `nonstop`: the full plan without pausing; trust flags are recorded in the summary instead of asking.

No mode lets the agent deploy, shift traffic, or run load or chaos tests against production.

## What it never does

- Edits a test to match wrong output, deletes or skips a failing test, or retries until green.
- Calls something passed that the evidence does not show as passed.
- Runs anything against production or reads production credentials. Deploy, release and post-release techniques are written as scripts or manifests and checked locally or as a dry run; a person applies them.
- Stores raw test output. Summaries keep commands (with secrets removed), exit codes, counts and durations.

## Opt-outs (planned)

- `verify.guard=off`: no question when a test file is loosened or a skip is added.
- `verify.doneWarning=off`: no warning when the agent says it is done without running a test.

Both will be settings and environment variables, documented here when they ship.

## What ships when

- **Now (P1):** the `verify-tests` skill with nine techniques (unit, functional, component, regression, smoke, coverage, mutation, property-based, fuzz), the `verify-run` and `verify-report` commands on both command hosts, and the discovery line.
- **Planned:** quality, security and UI skills; deploy, release and post-release references with locally validated scaffolds; the `verify-plan` and `verify-trust` commands; the trust guard hook; more languages. See [COVERAGE.md](COVERAGE.md).
