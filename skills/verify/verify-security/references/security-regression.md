# Security regression tests

Shared rules: [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- A vulnerability was found and is being fixed.
- A scanner finding was confirmed real.
- A threat-model mitigation has no test yet.

## Skip when

- The finding was a confirmed false positive (record why instead).

## Steps

1. Repo config first: use the project's test runner, folder and naming. No new framework.
2. Write the test before the fix. It must fail on the vulnerable code for the right reason.
3. Cover the reported input and its near variants (encoding, case, prefix tricks, empty, very long).
4. Apply the fix. The test passes; the full suite stays green.
5. Name the test after the class of bug, not the ticket, so it is found later.
6. Use fake data only. Never a real token, a real user record or a real exploit payload aimed at a live host.

## Trust check

- Revert the fix (or weaken it) and confirm the test fails again. A test that passes either way proves nothing.
- The test asserts the rejection itself, not just "no crash".

## Exit criteria

- Each fixed vulnerability has a test that failed before and passes after.
- The test runs in the normal suite and CI.

## Evidence

Test file and name, fail-before result, pass-after result, suite exit code.

## Anti-patterns

- Writing the test after the fix and never seeing it fail.
- Skipping or quarantining a security test that turns flaky.
- Putting a real secret or customer data into a fixture.

## Scaffold

Ran in a temp dir with `node --test`. Upload path guard, three tests (`../` traversal, sibling dir sharing the prefix `../up2/x`, plain name). With a weak guard (`startsWith(root)`) the result was pass 2, fail 1: the sibling test caught it. With `startsWith(root + path.sep)` the result was pass 3, fail 0.

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveUpload } from "./safe-path.mjs";
test("rejects ../ traversal out of the upload root", () => {
  assert.throws(() => resolveUpload("/srv/up", "../etc/passwd"), /escapes/);
});
test("rejects a sibling dir that shares the prefix", () => {
  assert.throws(() => resolveUpload("/srv/up", "../up2/x"), /escapes/);
});
test("allows a plain file name", () => {
  assert.equal(resolveUpload("/srv/up", "a.png"), "/srv/up/a.png");
});
```
