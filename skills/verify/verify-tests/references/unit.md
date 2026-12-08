# Unit tests

One function, class or module, in isolation, in milliseconds. The base of the pyramid. Shared rules: `_core.md`.

## When

- Any change to logic: a branch, a calculation, a parser, a validator, an error path.
- A new public function or a changed signature.
- A bug caught by a higher-level test (pin it down here too).

## Skip when

- The diff is docs, comments, formatting or renames only (say so).
- The code is pure wiring with no logic (a functional test covers it better).
- The only way to test it is to mock the unit itself.

## Steps

1. Find the repo's runner (`_core.md`, detect) and the test file next to the code or in the test folder; follow its style.
2. Write one test per behaviour: the normal case, each boundary, each error path the diff touches.
3. Run the narrowest command first, then the package's full unit suite.
4. Tools per stack (use the repo's choice first):
   - JS/TS: the `test` script; `node --test` (built in; run here), Vitest, Jest, Mocha (probe `--help` at runtime).
   - Python: `pytest` or `python -m unittest` (unittest built in; pytest flags: probe `--help`).
   - Go: `go test ./pkg/...` (built in). Rust: `cargo test`. Java: `mvn test` / `gradle test`.

## Trust check

- Red then green on the changed behaviour (`_core.md`).
- One hand mutation per changed branch: flip the comparison or return a constant; the suite must go red.

## Exit criteria

- New and old unit tests green; exit code 0.
- No new skip/only/xfail; no assertion removed without a reason.
- Every changed branch has a test that failed under a mutation.

## Evidence to report

Command, exit code, pass/fail/skip counts, the mutation you tried and its result (`_evidence.md`).

## Anti-patterns

- Asserting only that it "does not throw" or "returns something".
- Mocking the function under test, or its own private helpers.
- Copying the implementation's formula into the test (it agrees with any bug).
- One giant test with ten assertions; one failure hides the rest.
- Tests that depend on run order, the clock or the network.

## Scaffold

**Ran:** `node --test unit.test.mjs` (Node 26, temp folder)
**Result:** 4 passed, 0 failed
**Trust check:** hand mutation `100 - discountPct` → `100 + discountPct`: 1 failed; `> 100` → `> 101`: 1 failed

```js
// price.mjs
export function total(items, discountPct = 0) {
  if (discountPct < 0 || discountPct > 100) throw new RangeError("discount must be 0..100");
  const sum = items.reduce((a, i) => a + i.price * i.qty, 0);
  return Math.round(sum * (100 - discountPct)) / 100;
}

// unit.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { total } from "./price.mjs";

test("sums price x qty", () => {
  assert.equal(total([{ price: 2.5, qty: 2 }, { price: 1, qty: 3 }]), 8);
});
test("applies the discount and rounds to cents", () => {
  assert.equal(total([{ price: 9.99, qty: 1 }], 15), 8.49);
});
test("rejects a discount outside 0..100", () => {
  assert.throws(() => total([], 101), RangeError);
  assert.throws(() => total([], -1), RangeError);
});
test("empty cart is zero", () => {
  assert.equal(total([]), 0);
});
```
