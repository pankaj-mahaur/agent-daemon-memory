# Lint

Shared rules: [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- Every diff in a repo that has a linter config.
- CI fails on a lint job.

## Skip when

- The repo has no linter config and no lint script. Say so; do not add one unasked.
- The diff touches only files the linter ignores (docs, generated code).

## Steps

1. Find the repo's command: `package.json` scripts (`lint`), `Makefile`, `pyproject.toml`, CI workflow. Run that.
2. If there is no script, run the linter the config points to, on changed files only:
   - Python: ruff (VERIFIED: config order `.ruff.toml` > `ruff.toml` > `pyproject.toml [tool.ruff]`) — `ruff check <files>`.
   - Go: golangci-lint (VERIFIED: `.golangci.{yml,yaml,toml,json}`) — `golangci-lint run`.
   - JS/TS: eslint or biome — probe `--help` at runtime; use the config file in the repo.
   - Rust: `cargo clippy` — probe `--help` at runtime.
3. Run the same command on the base branch (or `git stash`) to get the baseline count.
4. Fix new findings in the code, not in the config.

## Trust check

- New findings vs baseline = 0. Count findings, not just the exit code.
- The config file is unchanged by this diff, or the change was asked for.
- Every new inline disable in the diff (`eslint-disable`, `noqa`, `nolint`, `#[allow]`) is listed in the report for the user to see, with or without a reason.

## Exit criteria

- The repo's lint command exits 0, or exits non-zero only for findings that also exist on the baseline.

## Evidence to report

- Command, exit code, finding count now and on the baseline, linter version.

## Anti-patterns

- Blanket disables (`/* eslint-disable */` at file top, `# noqa` with no code, `ruff: noqa`).
- Editing the config to drop a rule, or widening ignore globs.
- Running `--fix` with unsafe fixes and not reviewing the diff.
- Linting the whole repo and blaming the change for old findings.

## Scaffold

This run fetched ruff in a throwaway temp folder. In a user repo, use the pinned copy; don't fetch one unless the user asked for it.

**Ran:** `uvx ruff check .` (ruff via uvx, temp folder with `bad.py` and `ruff.toml`)
**Result:** `Found 2 errors.` (F401 unused import, E711 comparison to None)
**Trust check:** planted an unused import and `x == None` in `bad.py` → both reported, exit non-zero

```sh
printf 'import os\n\ndef f(x):\n    return x == None\n' > bad.py
printf '[lint]\nselect = ["E", "F"]\n' > ruff.toml
uvx ruff check .
```
