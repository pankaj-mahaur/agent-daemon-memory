# Verification

The verification pack helps the agent check its own change with the right
techniques, and says plainly when nothing was checked. This page covers the
engine; the skills and commands that drive it are documented with them.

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
`npx agent-daemon-memory@beta verify …`.

- `run`: plan the checks for this diff, run them, print the summary and write it to a file.
- `plan`: the same plan, run nothing, write nothing.
- `report`: print the last summary for this project.

Exit codes: `0` done (a run that checked nothing says so in the summary), `1` a check
failed or ran out of time, `2` a usage error.

### What it looks at

- `detect`: manifests, lockfiles, test configs, CI files and package scripts, for
  JavaScript/TypeScript (`package.json`, npm/pnpm/yarn/bun lockfiles, vitest, jest,
  mocha, node:test) and Python (`pyproject.toml`, `setup.cfg`, `requirements*.txt`,
  `pytest.ini`, pytest or unittest). No network, no installs. In a workspace monorepo
  only the packages the git diff touches are checked; the others are listed as not touched.
- `select`: one table of techniques. Each row says which stack it fits, when it applies,
  why it was picked, its estimated cost and its time box. Today: syntax check of the
  changed files, unit tests (the repo's own test script first), type check, lint and build.
- `run`: argv arrays, never a shell line, so the same commands work on Windows. npm runs
  as the npm that ships with this Node. Up to four checks run in parallel; output is read
  for pass/fail/skip counts (node:test, jest, vitest, pytest, unittest) and then dropped.
  Tool versions are probed and shown.

### Budgets

| Budget | Total | Used by |
|---|---|---|
| `agent` (default) | 60 s | the agent checking on its own |
| `full` | 5 min | the `verify-run` command |

Each check also has its own time box. A check that doesn't fit the budget is listed as
`skipped (budget: 60 s — run verify-run for the full plan)`. A check past its time box is
stopped with its whole process tree and reported as a timeout, never a pass. On the
`agent` budget the checks run without the agent and API tokens in the environment
(`ANTHROPIC_*`, `OPENAI_*`, `GITHUB_TOKEN`, `GH_TOKEN`, `NPM_TOKEN`, `*_API_KEY` and similar).
Changed files are passed as `./path` and deleted files are skipped.

### When nothing applies

- A docs-only change, a change with no code files, or a project in a stack the engine
  doesn't support yet (Ruby, Go, Rust, Java, PHP, C# and others): the summary says
  `No applicable technique for <reason>; ran nothing.`
- A planned test step that could not run (runner or dependencies not installed, budget
  used up), or ran without counts the engine can read: `Incomplete … This is not a pass.`
- No tests in the project: `No tests found — never a pass`, and the next step offers to
  add a first test (new test dependencies need your OK).

### Files

Everything is under `~/.agent-daemon/verify/<project>/` (or `$AD_ROOT/verify/…`); only
the engine writes there. Files are private to your user (0600).

- `last-summary.md`: the last run's summary; its full path is printed at the end of each run.
- `summaries/`: each session's own last summary; `report --session <id>` prints it.
- `runs/`: the run state of each session in each folder, kept 2 hours.
- `evidence/`: per run and per check: the technique, status, exit code, duration, counts
  and the command with secret values replaced. Never the command's output. Files older
  than 14 days are removed at the next run.
