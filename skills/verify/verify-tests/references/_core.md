# Shared core (every technique)

Every technique file follows these steps. Technique files only add what differs.

## 1. Detect

- Manifests and lockfiles: `package.json` (scripts `test`, `test:*`), `pyproject.toml` / `setup.cfg` / `tox.ini` / `pytest.ini`, `go.mod`, `Cargo.toml`, `pom.xml` / `build.gradle*`.
- Test folders and names: `test/`, `tests/`, `__tests__/`, `*_test.go`, `test_*.py`, `*.test.*`, `*.spec.*`.
- CI config (`.github/workflows/*.yml` and similar): the commands CI runs are the commands that count.
- Monorepo: run only the packages the diff touches (workspace filters such as `npm test -w <pkg>`, `pnpm --filter`, a package's own folder).
- Use the repo's own runner and scripts first. Read a tool's `--help` before passing flags you have not seen in this repo.
- Unsupported stack or no tests: say so. Never report a pass.

## 2. Setup gate

- Never add a tool, dependency, config file, fixture service (Docker, database) or CI job the user didn't ask for: name it in the report and go on.
- If the technique's tool is absent, report `not run: tool absent (<tool>)` and go on. Don't install it to get a result.
- `npx`, `uvx` or `docker` only for tools already pinned in the repo's lockfile or config, or images already present locally. Any download (a first-time `npx`/`uvx` fetch, `npx playwright install`, browsers, `docker pull`) is skipped and reported, unless the user already asked for it.
- Prefer built-ins (`node:test`, `unittest`, `go test`, `cargo test`). A new test file in the repo's existing style needs no OK.
- Any new suppression, ignore comment, skip marker, baseline file or snapshot update in the diff is listed in the report for the user to see before you call the work done.

## 3. Trust check (a test is only evidence if it can fail)

- **Red then green.** Run the new test against the code without the fix: revert only your own fix hunk from your own copy of it (never `git stash` or `git checkout` the user's tree), see it fail for the right reason, put the fix back, see it pass. Show both runs.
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

## 7. Scaffold format (every technique file)

The `## Scaffold` section of a technique file holds one concrete minimal example that was actually run, and says so in exactly these lines before the code block:

```
**Ran:** `<exact command>` (<runtime and version>, <where: temp folder, fixture>)
**Result:** <counts or output that proves it ran>
**Trust check:** <what was broken or planted> → <the red result>
```

When the example could not be run, the first line is instead `**Not run:** tool absent (<tool>)` (or `needs a human or infra (<why>)`), followed by `**Validated:** <what was checked instead, such as a dry run or a config check>`. The scaffold must not contain anything the file's anti-patterns ban.
