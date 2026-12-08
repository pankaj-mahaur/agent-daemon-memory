# Verification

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
