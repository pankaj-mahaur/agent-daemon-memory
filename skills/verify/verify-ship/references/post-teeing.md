# Post-release: traffic teeing

Shared rules: [_safety.md](../references/_safety.md) · [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- A new service version must be checked on real request shapes before it takes traffic.
- A rewrite must return the same answers as the old path (shadow compare).

## Skip when

- No production traffic exists yet, or recorded fixtures already cover the request shapes.
- The handler has side effects (payments, email, writes) that cannot be stubbed in the shadow copy.

## Steps

0. Use only tools, dependencies and config the repo already has, unless the user asked for this technique. If a tool is absent, report "not run: tool absent" and ask.
1. Write the tee as code: a copy of each request goes to a sink (shadow service, file, queue). The live response never waits on the sink.
2. Redact before the copy leaves the process: allowlist the fields that may be copied, drop the rest (auth headers, cookies, bodies with PII).
3. Make the shadow side read-only: stub or block writes and outbound calls.
4. Ship it OFF. A flag or env var enables it, a sample rate caps it. A human turns it on (R1, R3).
5. Compare shadow and live answers offline; report diffs by kind, not by user.

## Trust check

- Any alert silencing, sampling change or redaction exception in the diff is listed in the report and needs user approval.
- A test proves the sink gets only allowlisted fields.
- A test proves a sink failure or a slow sink does not change the live response.
- The default config has the tee off.

## Exit criteria

- Tee code, redaction test and off-by-default config are merged; turning it on is a named human step.

## Evidence

- Test command and pass count; the flag name and its default; the allowlist.

## Anti-patterns

- Copying raw requests with headers and cookies.
- Shadow writes to a shared database.
- Enabling the tee yourself against production.

## Scaffold

A tee with an allowlist, off by default, and a sink that cannot hurt the live path. Save as `tee.test.mjs`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";

const ALLOW = ["method", "path", "status"];
export function makeTee({ enabled = false, sink }) {
  return (req, res) => {
    if (!enabled) return;
    const copy = Object.fromEntries(ALLOW.map((k) => [k, req[k] ?? res[k]]));
    queueMicrotask(() => { try { sink(copy); } catch { /* never reach the live path */ } });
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

test("a failing sink does not throw into the caller", () => {
  const tee = makeTee({ enabled: true, sink: () => { throw new Error("down"); } });
  assert.doesNotThrow(() => tee({ method: "GET", path: "/" }, { status: 200 }));
});
```

**Ran:** `node --test tee.test.mjs` (temp dir, Node 26, 8 Dec 2026)

**Result:** exit 0, pass 3 fail 0

**Trust check:** the tests assert the safety property this file asks for; removing it turns them red.
