# Post-release: traffic teeing

Shared rules: [_safety.md](../references/_safety.md) · [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- A new service version must be checked on real request shapes before it takes traffic.
- A rewrite must return the same answers as the old path (shadow compare).

## Skip when

- No production traffic exists yet, or recorded fixtures already cover the request shapes.
- The handler has side effects (payments, email, writes) that cannot be stubbed in the shadow copy.

## Steps

0. Check `kubectl config current-context` and the terraform workspace before any cluster or state command; if it looks like production or is unknown, skip the step and report it as not run. Live-cluster or state commands need a named non-production context that the user's request already allows; without it, skip them and report it.
0. Use only tools, dependencies and config the repo already has, unless the user asked for this technique. If a tool is absent, report "not run: tool absent" and go on.
0. npx, uvx or docker only for tools already pinned in the repo's lockfile or config, or images already present locally. Any download (first-time npx or uvx fetch, docker pull, a profiler install) is skipped and reported, unless the user already asked for it.
1. Write the tee as code: a copy of each request goes to a sink (shadow service, file, queue). The live response never waits on the sink.
2. Redact before the copy leaves the process: allowlist the fields that may be copied, drop the rest (auth headers, cookies, bodies with PII).
3. Make the shadow side read-only: stub or block writes and outbound calls.
4. Ship it off by default. A flag or env var enables it, a sample rate caps it. A human turns it on (R1, R3).
5. Compare shadow and live answers offline; report diffs by kind, not by user.

## Trust check

- Any alert silencing, sampling change or redaction exception in the diff is listed in the report for the user to see.
- A test proves the sink gets only allowlisted fields.
- A test proves a sink failure or a slow sink does not change the live response.
- The default config has the tee off.

## Exit criteria

- Tee code, redaction test and off-by-default config are merged; turning it on is a named human step.

## Evidence to report

- Test command and pass count; the flag name and its default; the allowlist.

## Anti-patterns

- Copying raw requests with headers and cookies.
- Shadow writes to a shared database.
- Enabling the tee yourself against production.

## Scaffold

A tee with an allowlist, off by default, and a sink that cannot hurt the live path. Save as `tee.test.mjs`:

**Ran:** `node --test tee.test.mjs` (temp dir, Node 26, 8 Dec 2026)
**Result:** exit 0, pass 4 fail 0
**Trust check:** hand mutations: drop the `enabled` check → 1 failed; copy the whole request instead of the allowlist → 1 failed

```js
import { test } from "node:test";
import assert from "node:assert/strict";

const ALLOW = ["method", "path", "status"];
export function makeTee({ enabled = false, sink }) {
  return (req, res) => {
    if (!enabled) return;
    const copy = Object.fromEntries(ALLOW.map((k) => [k, req[k] ?? res[k]]));
    setImmediate(() => Promise.resolve().then(() => sink(copy)).catch(() => { /* never reach the live path */ }));
  };
}

test("off by default", async () => {
  const got = [];
  makeTee({ sink: (c) => got.push(c) })({ method: "GET", path: "/a" }, { status: 200 });
  await new Promise((r) => setImmediate(r));
  assert.equal(got.length, 0);
});

test("only allowlisted fields reach the sink", async () => {
  const got = [];
  const tee = makeTee({ enabled: true, sink: (c) => got.push(c) });
  tee({ method: "POST", path: "/login", headers: { authorization: "Bearer x" }, body: { password: "p" } }, { status: 201 });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(got, [{ method: "POST", path: "/login", status: 201 }]);
});

test("a failing sink does not throw, now or after a tick", async () => {
  const errors = [];
  const onErr = (e) => errors.push(e);
  process.on("uncaughtException", onErr);
  process.on("unhandledRejection", onErr);
  const tee = makeTee({ enabled: true, sink: () => { throw new Error("down"); } });
  assert.doesNotThrow(() => tee({ method: "GET", path: "/" }, { status: 200 }));
  makeTee({ enabled: true, sink: async () => { throw new Error("down"); } })({ method: "GET", path: "/" }, { status: 200 });
  await new Promise((r) => setTimeout(r, 20));
  process.off("uncaughtException", onErr);
  process.off("unhandledRejection", onErr);
  assert.deepEqual(errors, []);
});

test("a slow or blocking sink does not delay the caller", () => {
  const tee = makeTee({ enabled: true, sink: () => { const end = Date.now() + 300; while (Date.now() < end); } });
  const t0 = performance.now();
  tee({ method: "GET", path: "/" }, { status: 200 });
  assert.ok(performance.now() - t0 < 50, "tee blocked the caller");
});
```
