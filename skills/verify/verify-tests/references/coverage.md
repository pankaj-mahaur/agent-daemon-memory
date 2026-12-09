# Coverage

Which changed lines did no test execute? A gap finder, never a quality gate on its own: a line can be covered by a test that asserts nothing. Pair it with mutation (`mutation.md`). Shared rules: `_core.md`.

## When

- After writing tests for a change, to find changed lines and branches no test reached.
- The repo already gates on coverage in CI (then run it the way CI does).
- The user asks how well a change is tested.

## Skip when

- No coverage tool is set up and the user hasn't OK'd adding one; Node's built-in coverage needs no install.
- Docs-only diff.
- As proof that tests are good: use mutation for that.

## Steps

1. Use the repo's coverage command if it has one (a `coverage` script, CI config).
2. Otherwise a built-in or already-installed tool:
   - JS/TS: `node --test --experimental-test-coverage` (built in, Node 22+; run here); c8 or the runner's `--coverage` (probe at runtime).
   - Python: coverage.py `coverage run -m pytest` then `coverage report` (probe at runtime).
   - Go: `go test -cover ./...` / `-coverprofile` (built in). Rust: cargo-llvm-cov (VERIFIED). Java: JaCoCo (probe at runtime).
3. Read coverage for the changed files and lines only (diff coverage), not the project total.
4. For each uncovered changed line: add a test, or say why it doesn't need one.

## Trust check

- Coverage proves execution, not checking. For each new test that raised coverage, do one hand mutation on the newly covered lines; the test must go red (`mutation.md`).

## Exit criteria

- Every changed line and branch is covered or has a written reason.
- The project's existing coverage threshold (if any) still passes; no threshold lowered.

## Evidence to report

Command, exit code, coverage of the changed files (lines/branches) before and after, uncovered changed lines with reasons.

## Anti-patterns

- Gating "done" on a coverage percentage alone.
- Tests that call code without asserting, written to raise the number.
- Lowering the threshold or adding ignore comments to pass the gate.
- Reporting the whole-project number when only the diff matters.

## Scaffold

**Ran:** `node --test --experimental-test-coverage unit.test.mjs` (Node 26, `price.mjs` and `unit.test.mjs` from `unit.md`)
**Result:** `price.mjs | 100.00 | 100.00 | 100.00` (line, branch, function %)
**Trust check:** coverage is not a trust check; the hand mutations in `unit.md` (both killed) decide whether those tests check anything

```sh
node --test --experimental-test-coverage unit.test.mjs
# ℹ file      | line % | branch % | funcs %
# ℹ price.mjs | 100.00 |   100.00 |  100.00
```
