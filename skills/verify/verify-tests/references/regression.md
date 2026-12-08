# Regression tests

A test that reproduces a reported bug, fails on the unfixed code, and passes after the fix. The strongest trust check there is. Shared rules: `_core.md`.

## When

- Every bug fix, without exception.
- A bug found by a higher-level test, a user report, a log or a fuzz/property run.

## Skip when

- Never for a real bug fix. If you truly can't reproduce it in a test (needs production data, hardware, timing), say so and say what you checked instead.

## Steps

1. Reproduce first: write the test from the bug report's exact input and expected output, before touching the code.
2. Run it on the unfixed code: it must fail, and fail for the reported reason (read the message).
3. Fix the code. Run it again: green. Then run the surrounding suite.
4. Name the test after the bug (what broke, issue number if there is one).
5. Put it at the lowest level that reproduces the bug (pyramid, `_core.md`).
6. Tools: the repo's unit or functional runner (see `unit.md`, `functional.md`).

## Trust check

- The red run on the unfixed code is the trust check. Show both runs. A test that was never red proves nothing about the fix.
- If you wrote the fix first, revert only your own fix hunk from your own copy (never `git stash` the user's tree), run the test, see red, put the fix back.

## Exit criteria

- Red on the unfixed code for the right reason, green on the fix.
- The rest of the suite still green; exit code 0.

## Evidence to report

Both commands and exit codes: red (with the failing assertion's message) and green; the bug the test names.

## Anti-patterns

- Testing a simpler cousin of the bug instead of the reported input.
- Writing the test after the fix and never seeing it fail.
- Weakening an existing test that caught the bug.
- A test so broad it would pass with or without the fix.
- Fixing the symptom in the test's path only (special-casing the test input).

## Scaffold

**Ran:** `node --test regression.test.mjs` (Node 26, temp folder)
**Result:** 1 passed against `price.mjs` from `unit.md`
**Trust check:** against an unfixed copy (no rounding): 1 failed (`0.30000000000000004 !== 0.3`)

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { total } from "./price.mjs";

// Bug: float noise leaked into totals (0.30000000000000004).
// Red on the unfixed code, green after rounding to cents.
test("regression: totals are rounded to cents (bug: float noise in the total)", () => {
  assert.equal(total([{ price: 0.1, qty: 1 }, { price: 0.2, qty: 1 }]), 0.3);
});
```
