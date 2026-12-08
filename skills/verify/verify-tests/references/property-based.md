# Property-based tests

State a rule that holds for every input, generate hundreds of inputs, and check the rule. Finds the cases nobody thought to write down. Shared rules: `_core.md`.

## When

- The code has an invariant: encode/decode round trip, idempotence (`f(f(x)) == f(x)`), ordering, conservation (totals add up), or a simple reference model to compare against.
- Parsers, serializers, sorting, pricing, date math, data structure operations.

## Skip when

- No clear property: a property that restates the implementation proves nothing.
- UI rendering or code dominated by I/O.
- The repo has no property library and the user hasn't OK'd one: a seeded loop with built-ins works (scaffold below).

## Steps

1. Write the property in one sentence first ("a discount never raises the total").
2. Pick a generator that covers edges: empty, zero, negative, huge, unicode, duplicates.
3. Fix and print the seed so any failure reproduces; set a run count (100–1000) inside the time box.
4. When it fails: shrink to the smallest failing input, fix the code, and pin that input as a plain example test.
5. Tools per stack (all probe `--help`/docs at runtime): JS/TS fast-check; Python Hypothesis (`@given`, `@example`, `@seed`; its database is a cache, not a record); Rust proptest; Java jqwik; Go rapid or `testing/quick` (built in).

## Trust check

- Plant a bug that breaks the property for some inputs only: the run must find it with the printed seed.

## Exit criteria

- The property holds for the full run count; the seed is in the report.
- Every failure found is fixed and pinned as an example test.

## Evidence to report

Property in words, command, exit code, run count, seed, shrunk counterexample if any, the planted bug and its result.

## Anti-patterns

- Properties that copy the implementation.
- Filtering out most generated inputs, so almost nothing is tested.
- Random seeds that are never printed (a failure you can't reproduce).
- Raising the run count until a flaky property passes.

## Scaffold

**Ran:** `node --test property.test.mjs` (Node 26, `price.mjs` from `unit.md`; no library)
**Result:** 2 passed, 0 failed
**Trust check:** planted bug (adds 1 to the total when the discount is 37) with `PROP_SEED=1`: 1 failed, seed in the message

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { total } from "./price.mjs";

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const SEED = Number(process.env.PROP_SEED ?? Date.now() % 1e9);

test(`property: discount never raises the total, 0% is identity (seed ${SEED})`, () => {
  const r = rng(SEED);
  for (let run = 0; run < 500; run++) {
    const items = Array.from({ length: Math.floor(r() * 5) }, () => ({ price: Math.round(r() * 10000) / 100, qty: Math.floor(r() * 4) }));
    const pct = Math.floor(r() * 101);
    const full = total(items, 0);
    assert.ok(total(items, pct) <= full + 1e-9, `run ${run} seed ${SEED}: ${JSON.stringify({ items, pct })}`);
    assert.equal(total(items, 0), full, `run ${run} seed ${SEED}: not deterministic`);
    assert.ok(total(items, 100) === 0, `run ${run} seed ${SEED}: 100% off is free`);
  }
});

test("pinned example from an earlier failing seed", () => {
  assert.equal(total([{ price: 0.07, qty: 3 }], 33), 0.14);
});
```
