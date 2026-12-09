# Mutation testing

Change the code on purpose (a mutant) and check a test fails. A surviving mutant is a line the tests run but don't check. The best judge of new or edited tests. Shared rules: `_core.md`.

## When

- New or changed tests on changed code: judge them before claiming they protect the change.
- Security, money, permission or parsing logic.
- The user runs the full plan (`verify-run`) or asks how strong the tests are.

## Skip when

- On the agent's own cheap budget for a whole project: mutation is slow. Run it on the changed lines only, or leave it to `verify-run`.
- Test-only diffs with no code change (nothing to mutate).
- No tool installed and no OK to add one: do hand mutations instead (below).

## Steps

1. Scope to the diff. Never mutate the whole project on your own.
2. Tool per stack, only if installed or the user OKs it:
   - JS/TS: StrykerJS `npx stryker run` with `stryker.config.mjs` (VERIFIED); incremental mode: probe `--help` at runtime.
   - Python: mutmut `mutmut run`, config in `[tool.mutmut]` or `setup.cfg` (VERIFIED).
   - Rust: `cargo mutants --in-diff <diff file>` (VERIFIED). Java: PIT `pitest-maven` `mutationCoverage` (VERIFIED). Go: gremlins `gremlins unleash` (VERIFIED).
   - Flags beyond these: probe `--help` at runtime.
3. No tool: hand mutation. For each changed branch, make one small change (flip `<` to `<=`, `-` to `+`, drop a condition, return a constant), run the tests, record red or survived, undo from your own copy.
4. For each survivor: add or sharpen a test, or justify it as equivalent (the change can't alter behaviour).

## Trust check

- Mutation is itself the trust check. Make sure the mutated file is the one the tests import (a survivor because the tests ran a built copy is a setup error, not a result).

## Exit criteria

- No surviving mutants on changed lines, or each survivor justified as equivalent.
- Original code restored and the suite green afterwards.

## Evidence to report

Tool and command (or "hand mutation"), mutants killed/survived/timed out on changed lines, mutation score, each survivor with its line and verdict.

## Anti-patterns

- Running the whole project and blowing the time box.
- Calling a survivor "equivalent" without saying why.
- Leaving a mutant in the code (undo every change; check the diff after).
- Weakening the mutant set or config to raise the score.
- Undoing with a blanket `git checkout` that also throws away unrelated work.

## Scaffold

**Ran:** `node --test unit.test.mjs` (Node 26, after each hand mutation, `price.mjs` and `unit.test.mjs` from `unit.md`; no tool)
**Result:** baseline 4 passed; mutant A `(100 - discountPct)` → `(100 + discountPct)`: 1 failed (killed); mutant B `discountPct > 100` → `discountPct > 101`: 1 failed (killed); restored: 4 passed
**Trust check:** the mutation run is the trust check; restored code green afterwards

```sh
cp price.mjs price.bak
sed -i 's/(100 - discountPct)/(100 + discountPct)/' price.mjs
node --test unit.test.mjs     # expect: fail 1  (killed)
cp price.bak price.mjs
sed -i 's/discountPct > 100/discountPct > 101/' price.mjs
node --test unit.test.mjs     # expect: fail 1  (killed)
cp price.bak price.mjs
node --test unit.test.mjs     # expect: pass 4
```

StrykerJS on the diff, when installed (Stryker config VERIFIED; not run here):

```js
// stryker.config.mjs
export default { testRunner: "command", commandRunner: { command: "node --test" }, mutate: ["price.mjs"] };
```
