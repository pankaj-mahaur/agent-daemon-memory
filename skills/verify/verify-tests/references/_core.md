# Shared core (every technique)

Every technique file follows these six steps. Technique files only add what differs.

## 1. Detect

- Manifests and lockfiles: `package.json` (scripts `test`, `test:*`), `pyproject.toml` / `setup.cfg` / `tox.ini` / `pytest.ini`, `go.mod`, `Cargo.toml`, `pom.xml` / `build.gradle*`.
- Test folders and names: `test/`, `tests/`, `__tests__/`, `*_test.go`, `test_*.py`, `*.test.*`, `*.spec.*`.
- CI config (`.github/workflows/*.yml` and similar): the commands CI runs are the commands that count.
- Monorepo: run only the packages the diff touches (workspace filters such as `npm test -w <pkg>`, `pnpm --filter`, a package's own folder).
- Use the repo's own runner and scripts first. Read a tool's `--help` before passing flags you have not seen in this repo.
- Unsupported stack or no tests: say so. Never report a pass.

## 2. Setup gate

A new dependency, config file, fixture service (Docker, database) or CI job needs the user's OK before you add it. Prefer what is already installed and built-ins (`node:test`, `unittest`, `go test`, `cargo test`). Writing a new test file in the repo's existing style needs no OK.

## 3. Trust check (a test is only evidence if it can fail)

- **Red then green.** Run the new test against the code without the fix (stash it, or comment the change out), see it fail for the right reason, restore the fix, see it pass. Show both runs.
- **Hand mutation.** Change one thing the test should guard (flip a comparison, drop a branch, return a constant), run, see red, undo. Undo from your own copy, never with a blanket `git checkout`.
- **Test-diff report.** When test files changed, list: removed or loosened assertions, deleted tests, new skip/only/xfail/todo markers, updated snapshots, assertions rewritten to match new output. Each one needs a reason in the report.

## 4. Evidence

Exact command, exit code, pass/fail/skip counts, duration, seeds, tool version where it matters. Format: `_evidence.md`. Never paste raw logs with secrets; counts and the failing test names are enough.

## 5. Universal anti-patterns

- Mocking the unit under test, or asserting on the mock instead of the result.
- Editing a test to match buggy output; deleting a failing test; adding skip/only/xfail.
- Retry until green; raising timeouts to hide a race.
- Blind snapshot updates (`-u`) without reading the diff.
- Assertions that only check "no throw", "is defined" or "was called".
- Special-casing test inputs in production code.
- Testing a simpler cousin of the bug instead of the reported case.
- Claiming a pass from a partial run (one file, one package) without saying it was partial.

## 6. The pyramid

Many fast low-level tests, fewer functional ones, very few end-to-end. When a high-level test catches a bug, add a low-level test that pins it too. Run the cheapest level first; stop and report at the first real failure.
