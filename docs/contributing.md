# Contributing

## Before every push or PR: `npm run ci:local`

Run it in your own terminal. It is the main gate: GitHub does not run the test suite on pull requests.

```
npm run ci:local                    # everything (see below)
npm run ci:local -- --quick         # only the test files touched vs origin/main, plus their dependents by name
npm run ci:local -- --file <text>   # only test files whose path contains <text> (repeatable)
```

It runs, in order: brand, claims, flows personal, flows imports and packs checks, the package build,
`claude plugin validate` on the built trees (only when the `claude` CLI is on PATH), then every test
file in parallel (as many at a time as there are CPUs), then the two hook-latency files alone. It prints
a pass/fail line per step, the total time, and exits non-zero on any real failure.
`--quick` and `--file` run tests only; run the full command before you open the PR.

The catalog step scans for private names. When `catalog/` or `evals/catalog/` differs from
`origin/main`, it needs `AD_PRIVATE_DENYLIST`: the path of a file you keep outside the repo, one name
per line that must never be published (your employer, clients, people, hosts). Without it the step
fails. A change that leaves the catalog alone does not need it, and GitHub never asks for it.

Every step runs with `HOME`, `USERPROFILE`, `XDG_*`, `CLAUDE_CONFIG_DIR` and the other host's config-home variable pointed at a fresh
temp home, removed afterwards, so the run never touches your real `~/.agent-daemon` or a host's
config home. At the end it prints how the real `~/.agent-daemon` changed (file list and mtimes only).

### In an agent's shell (`AD_TOOL_SHELL=1`)

Seam tests refuse to run inside an agent's shell. `ci:local` leaves `AD_TOOL_SHELL` set, skips those
files cleanly (they are counted, not failures) and prints how many. Run `ci:local` in your own terminal
for them; the nightly run covers them too.

## What GitHub runs

- Pull requests and pushes to `main`: `test.yml` runs one `quick` job (about a minute: brand, claims, flows
  checks, build) and `validate-plugin.yml` validates the built plugin trees. A new push cancels the old run
  of the same PR. No tests run here.
- Nightly (21:30 UTC, about 03:00 IST) and `workflow_dispatch` of `test.yml`: the full matrix, on ubuntu,
  macOS and Windows, node 22 and 24, with the flows shards, the flows run and the install e2e. On dispatch
  you can pick one OS. The release workflow dispatches `test.yml` on `main`, so a release runs it all.
- A failed nightly opens one issue labelled `nightly-ci` with the failing jobs, or comments on the open one.
  It blocks nobody.

There is no local Windows or macOS: failures that only show on those systems appear in the nightly run.
