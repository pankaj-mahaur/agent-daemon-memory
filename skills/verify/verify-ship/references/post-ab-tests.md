# Post-release: A/B tests and experiments

Shared rules: [_safety.md](../references/_safety.md) · [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- A change should be judged by a user metric (conversion, retention), not by opinion.
- A flag rollout needs a control group.

## Skip when

- Too little traffic to reach the sample size in a sensible time; ship behind a flag and watch guardrails instead.
- The change is a fix, a legal or a safety change; everyone gets it.

## Steps

0. Check `kubectl config current-context` and the terraform workspace before any cluster or state command; if it looks like production or is unknown, skip the step and report it as not run. Live-cluster or state commands need a named non-production context that the user's request already allows; without it, skip them and report it.
0. Use only tools, dependencies and config the repo already has, unless the user asked for this technique. If a tool is absent, report "not run: tool absent" and go on.
0. npx, uvx or docker only for tools already pinned in the repo's lockfile or config, or images already present locally. Any download (first-time npx or uvx fetch, docker pull, a profiler install) is skipped and reported, unless the user already asked for it.
1. Pre-register before launch: hypothesis, one primary metric, guardrail metrics, minimum effect, sample size per arm, stop date. Commit it.
2. Compute the sample size from baseline rate, effect, alpha 0.05 and power 0.8.
3. Assign by the flag system with a stable hash of (experiment, unit id); the same unit always gets the same arm.
4. Log an exposure event when the user actually sees the variant, not at assignment.
5. No peeking: read the result once at the planned sample size, or use a sequential method chosen up front.
6. Privacy review before launch: what is collected, consent, retention. Start with the flag off (R3); turning it on is a human step.

## Trust check

- Any alert silencing, sampling change or redaction exception in the diff is listed in the report for the user to see.
- An A/A check or a sample-ratio-mismatch test passes (arms within the expected split).
- The assignment test shows the split is near the target and stable for a unit.
- The analysis uses exposed units only.

## Exit criteria

- Pre-registration committed, assignment and exposure code tested, privacy review done or marked pending.

## Evidence to report

- The pre-registration file, the sample size math, the assignment test result.

## Anti-patterns

- Stopping as soon as p < 0.05.
- Changing the primary metric after seeing results.
- Random assignment per request (a user flips arms).
- Counting users who were assigned but never exposed.

## Scaffold

Stable hash assignment plus a sample-size function, tested. Save as `ab.test.mjs`:

**Ran:** `node --test ab.test.mjs` (temp dir, Node 26, 8 Dec 2026)
**Result:** exit 0, pass 3 fail 0
**Trust check:** hand mutation: hash → `Math.random()` → 1 failed

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

export function assign(experiment, unitId, split = 0.5) {
  const h = createHash("sha256").update(`${experiment}:${unitId}`).digest().readUInt32BE(0);
  return h / 2 ** 32 < split ? "control" : "treatment";
}
// Two-proportion sample size per arm, alpha 0.05 two-sided, power 0.8.
export function sampleSize(p1, p2) {
  const za = 1.96, zb = 0.8416, pbar = (p1 + p2) / 2;
  const n = (za * Math.sqrt(2 * pbar * (1 - pbar)) + zb * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2))) ** 2 / (p1 - p2) ** 2;
  return Math.ceil(n);
}

test("assignment is stable per unit", () => {
  assert.equal(assign("exp1", "u42"), assign("exp1", "u42"));
});

test("split is near 50/50 (no sample ratio mismatch)", () => {
  let c = 0;
  for (let i = 0; i < 20000; i++) if (assign("exp1", `u${i}`) === "control") c++;
  assert.ok(Math.abs(c / 20000 - 0.5) < 0.02, String(c));
});

test("sample size for 10% -> 12% is about 3.8k per arm", () => {
  const n = sampleSize(0.10, 0.12);
  assert.ok(n > 3700 && n < 4000, String(n));
});
```
