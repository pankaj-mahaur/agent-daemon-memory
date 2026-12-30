# Post-release: chaos and fault injection

Shared rules: [_safety.md](../references/_safety.md) · [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- A claim like "we survive a slow database" or "retries handle a dropped connection" must be proven.
- New timeouts, retries, circuit breakers or fallbacks ship.

## Skip when

- No timeout or fallback exists yet; write those first.
- Only production exists (no staging). Do not run chaos there (R1).

## Steps

0. Check `kubectl config current-context` and the terraform workspace before any cluster or state command; if it looks like production or is unknown, skip the step and report it as not run. Live-cluster or state commands need a named non-production context that the user's request already allows; without it, skip them and report it.
0. Use only tools, dependencies and config the repo already has, unless the user asked for this technique. If a tool is absent, report "not run: tool absent" and go on.
0. npx, uvx or docker only for tools already pinned in the repo's lockfile or config, or images already present locally. Any download (first-time npx or uvx fetch, docker pull, a profiler install) is skipped and reported, unless the user already asked for it.
1. Start local: inject the fault in-process (wrapper) or with toxiproxy between the app and its dependency on your machine.
2. For a cluster, write the manifest only (Chaos Mesh or Litmus). Each one states: hypothesis, steady-state metric, abort condition, a narrow selector (one namespace, one label, a small percent), and a duration. Unverified tool names: probe at runtime.
3. Validate the manifest offline: `kubectl apply --dry-run=client -f` or `kubeconform`. A server dry-run only against a named staging context with the user's OK. Never a real apply without an OK (R2).
4. Running it in staging needs an explicit OK for that run (R1, R3). Production: never.
5. Compare the steady-state metric before, during and after; report whether the hypothesis held.

## Trust check

- Any alert silencing, sampling change or redaction exception in the diff is listed in the report for the user to see.
- The fault was really injected (the wrapper counted it, or the proxy shows the toxic).
- The test fails when the fallback is removed.
- The manifest has a duration and an abort condition; the selector cannot match all pods.

## Exit criteria

- Local fault test green, manifest written and dry-run clean, staging run done with OK or marked "not run: needs OK".

## Evidence to report

- Command and result of the local test; the dry-run output; the hypothesis and whether it held.

## Anti-patterns

- Selector `{}` or a whole namespace with no percent.
- No duration, so the fault stays until someone notices.
- A chaos run with no hypothesis ("let's see what breaks").
- Running against production or a shared env without an OK.

## Scaffold

An in-process fault wrapper (no proxy needed) and a test that proves the fallback works. Save as `chaos.test.mjs`:

**Ran:** `node --test chaos.test.mjs` (temp dir, Node 26, 8 Dec 2026)
**Result:** exit 0, pass 2 fail 0
**Trust check:** hand mutation: remove the fallback `catch` → 2 failed
**Not run:** tool absent (toxiproxy, Chaos Mesh, Litmus) Unverified tool names: probe at runtime.

```js
import { test } from "node:test";
import assert from "node:assert/strict";

export function withFaults(fn, { failRate = 0, delayMs = 0, rng = Math.random }) {
  const stats = { calls: 0, injected: 0 };
  const wrapped = async (...a) => {
    stats.calls++;
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    if (rng() < failRate) { stats.injected++; throw new Error("injected fault"); }
    return fn(...a);
  };
  return Object.assign(wrapped, { stats });
}

async function getPrice(dep, timeoutMs = 50) {
  try {
    return await Promise.race([dep(), new Promise((_, j) => setTimeout(() => j(new Error("timeout")), timeoutMs))]);
  } catch { return { price: null, stale: true }; }
}

test("hypothesis: a failing dependency gives a stale answer, not an error", async () => {
  const dep = withFaults(async () => ({ price: 10 }), { failRate: 1 });
  assert.deepEqual(await getPrice(dep), { price: null, stale: true });
  assert.equal(dep.stats.injected, 1);
});

test("hypothesis: a slow dependency hits the timeout", async () => {
  const dep = withFaults(async () => ({ price: 10 }), { delayMs: 200 });
  const t0 = Date.now();
  assert.equal((await getPrice(dep)).stale, true);
  assert.ok(Date.now() - t0 < 150);
});
```
