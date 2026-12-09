# Tap compare (old vs new on the same inputs)

Safety first: [_safety.md](_safety.md). Shared rules:
[../../verify-tests/references/_core.md](../../verify-tests/references/_core.md),
[../../verify-tests/references/_evidence.md](../../verify-tests/references/_evidence.md).

Tools:

- node (or the repo's language)
- no extra tool needed

## When

- A rewrite, refactor or migration must return the same results as the old path.
- A new service replaces an old one behind the same API.
- A serializer, pricing, ranking or parser change claims "no behaviour change".

## Skip when

- The behaviour is meant to change everywhere (then test the new spec instead).
- There is no recorded or generated input set, and the user does not want one.
- Comparing needs live production traffic: recording or replaying real
  traffic is a human step (R1, R4).

## Steps

1. Get inputs: recorded fixtures in the repo, generated cases, or a
   sanitized sample a human exported. No raw production data with PII.
2. Write a harness that runs each input through the old and the new path.
3. Normalize volatile fields (ids, timestamps, durations, key order) with an
   explicit list. Everything else must match exactly.
4. Print every difference with the input that caused it, plus a total.
5. Exit non-zero on any difference and on an empty input set.
6. Triage each difference: bug, intended change (needs user OK), or a field
   to normalize (list it in the report).

## Trust check

- Plant one known difference and confirm the harness reports it.
- Confirm the normalize list is short and named; a harness that drops most
  fields proves nothing.
- An empty input set must fail, not pass.

## Exit criteria

- Zero unexplained differences over the agreed input set.
- Every normalized field and every accepted difference listed and approved.

## Evidence to report

- Harness path, input count, difference count, exit code.
- Normalized field list; accepted differences with reasons.

## Anti-patterns

- Normalizing until the diff is empty.
- Comparing only status codes, not bodies.
- Replaying real user traffic from an agent session.
- Passing when no cases ran.

## Scaffold

**Ran:** `node tap-compare.mjs` (Node 26.13.1, temp folder with recorded.json)
**Result:** `replayed=3 diffs=1`, exit 1: a real float-rounding difference
**Trust check:** the planted rounding change in newPrice is reported as `DIFF {"qty":3,"unit":0.1}`; an empty input set exits 2

An offline harness over two local functions, run in a temp dir. It found a
real difference: float rounding.

```js
// tap-compare.mjs
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";

const VOLATILE = new Set(["requestId", "timestamp", "durationMs"]);
function normalize(v) {
  if (Array.isArray(v)) return v.map(normalize);
  if (v && typeof v === "object") {
    return Object.fromEntries(Object.keys(v).sort()
      .filter((k) => !VOLATILE.has(k)).map((k) => [k, normalize(v[k])]));
  }
  return v;
}

// The two implementations under comparison (import yours here).
function oldPrice({ qty, unit }) { return { total: qty * unit, requestId: Math.random(), timestamp: Date.now() }; }
function newPrice({ qty, unit }) { return { total: Math.round(qty * unit * 100) / 100, timestamp: Date.now(), requestId: "x" }; }

const cases = JSON.parse(readFileSync(new URL("./recorded.json", import.meta.url), "utf8"));
if (cases.length === 0) { console.log("no cases: nothing proven"); process.exit(2); }
let diffs = 0;
for (const c of cases) {
  const a = normalize(oldPrice(c)), b = normalize(newPrice(c));
  if (!isDeepStrictEqual(a, b)) { diffs++; console.log("DIFF", JSON.stringify(c), JSON.stringify(a), JSON.stringify(b)); }
}
console.log(`replayed=${cases.length} diffs=${diffs}`);
process.exit(diffs ? 1 : 0);
```

`recorded.json`: `[{"qty":2,"unit":5},{"qty":3,"unit":0.1},{"qty":0,"unit":9}]`

Ran (8 Dec 2026, temp dir): `node tap-compare.mjs` -> exit 1

Result line: `DIFF {"qty":3,"unit":0.1} {"total":0.30000000000000004} {"total":0.3}` / `replayed=3 diffs=1`.
