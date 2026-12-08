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
| hard | `flags` | a new skip (`it.skip`, `it.skipIf`, `xit`, `@pytest.mark.skip`, `t.Skip`, `#[ignore]`, `#[cfg_attr(…, ignore)]`, `@Disabled`, assumptions), a new `.only`/`fit`, a new xfail (`it.failing`, `@pytest.mark.xfail`, `@unittest.expectedFailure`), a weaker assertion (`toBeTruthy`, `assert x`, `assert!(true)`, `assertNotNull`, a bare `#[should_panic]`, `… or True`), assertions dropped with their operands gone, an assertion turned into a log line (`t.Fatal` → `t.Log`), a snapshot swapped in for a value check, an equality check loosened to a range (`toBe(3)` → `toBeGreaterThan(0)`), a broader expected exception (`pytest.raises(Exception)`, `assertThrows(Exception.class, …)`, `toThrow()`), a bare `return` before the rest of a test |
| soft | `info` | fewer strong matchers with the assertion count kept, an expected value edited, a file skipped for size. Shown, never counted as tampering |

Files over 1 MB or 20,000 lines are skipped (`info: skipped-large`).

`trustReport({ repo, base = "HEAD", head })` is the git-diff gate. It lists the files
changed since `base` (the working tree and untracked files when `head` is omitted; a
committed range when it is given), keeps the test files, and runs `detect` on each. It
also flags a deleted test file and a rewritten or deleted snapshot store (`.snap`,
`.ambr`, `__snapshots__/`). git runs with argv arrays and no shell. Result:
`{ flags: [{ file, kind, detail }], info: [...], files: [{ path, lang, status, flags, info }] }`.

`redGreen({ repo, command, fix = "HEAD", base = fix^1, timeoutMs = 120000 })` proves a
fix. It checks the base out into a throwaway worktree, puts the fix's test files on top
and runs `command` (an argv array, e.g. `["npm", "test"]`): it must fail. Then it runs the
same command on the fix: it must pass. Status: `proven`, `not-red` (the new tests
already passed before the fix), `not-green`, `timeout`, `no-tests` or `error`. Each run
is time-boxed; the user's working tree is never touched; `node_modules` and a `.venv` in
the repo are linked into the worktrees. A stash ref (`stash@{0}`) works as `fix`.

### Shell write targets — `src/verify/write-targets.mjs`

`writeTargets(command)` returns `{ targets, unknown, reasons }`: the paths a shell
command writes or deletes (redirects, `tee`, `rm`/`mv`/`cp`/`ln`/`install`/`touch`/
`mkdir`/`truncate`/`shred`, `dd of=`, `sed -i`/`perl -i` including BSD `sed -i ''`,
`cd` tracking, subshells and `$(…)`). `unknown: true` means it may write somewhere the
parser can't name: a script or interpreter, a dynamic path or glob, `git checkout`, an
output flag (`-o`, `-O`, `--output`, `--outDir`), `sudo`/`doas` (unwrapped, still
unknown). Input over 64 KB or 200 commands is unknown. Callers ask on unknown, or rely
on the git-diff gate. It is pure and takes microseconds per command.

### Mutation on changed lines — `src/verify/mutate.mjs`

`mutate({ repo, base, lang, timeoutMs = 300000 })` mutates only the source lines changed
since `base`, with the tool the repo already has:

| Language | Tool | Scoping |
|---|---|---|
| JS/TS | Stryker (`node_modules/.bin/stryker` or PATH) | `--mutate file:from-to,…` + `--incremental` |
| Python | mutmut | `--paths-to-mutate` (2.x) |
| Rust | cargo-mutants | `--in-diff <diff>` |
| Java | PIT (maven or gradle plugin) | `targetClasses` of the changed files |
| Go | gremlins | `unleash --diff <base>` |

`probeMutationTool({ repo, lang })` checks the tool and its version at run time. Nothing
is installed: a missing tool returns `status: "not-set-up"` with the setup command, for
the user to OK. Results: `{ status, tool, version, score, total, killed, survived,
noCoverage, survivors: [{ file, line, mutator, replacement }], ms }`. Runs are time-boxed
(`status: "timeout"`), and the report is parsed into counts; raw output is not kept.

### Measured

Fixture sets live in `test/fixtures/verify/`. The `*-holdout.mjs` sets were written after
the rules were final and are never tuned on.

| Check | Dev fixtures | Held-out |
|---|---|---|
| tamper detector, hard tier | 102 pairs, precision 1.00, recall 1.00 | 27 pairs, precision 1.00, recall 0.71 |
| writeTargets (paths) | 74 commands, exact 74/74 | 22 commands, exact 21/22, precision 0.95, recall 1.00, no silent miss |

Held-out misses (known limits): `toEqual(expect.any(Array))`, `assertAlmostEqual` with a
huge delta, `assertThrows` → `assertDoesNotThrow`, a class gated by
`@EnabledIfEnvironmentVariable`; `cp "$HOME/x" .` names `.` instead of saying unknown.

`node scripts/verify-guard-mutation.mjs` disables each guard rule in turn and runs the
guard tests; every mutant must be killed.
