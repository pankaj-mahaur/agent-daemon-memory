# Post-release: distributed tracing

Shared rules: [_safety.md](../references/_safety.md) · [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- A request crosses processes (API, queue, worker, database) and latency or errors cannot be placed.
- A new service boundary or queue ships.

## Skip when

- A single process with good wide events (see [post-logs-events.md](post-logs-events.md)) already answers the questions.
- No collector or backend exists and none is planned; do not add a dead exporter.

## Steps

0. Check `kubectl config current-context` and the terraform workspace before any cluster or state command; if it looks like production or is unknown, skip the step and report it as not run. Live-cluster or state commands need a named non-production context that the user's request already allows; without it, skip them and report it.
0. Use only tools, dependencies and config the repo already has, unless the user asked for this technique. If a tool is absent, report "not run: tool absent" and go on.
0. npx, uvx or docker only for tools already pinned in the repo's lockfile or config, or images already present locally. Any download (first-time npx or uvx fetch, docker pull, a profiler install) is skipped and reported, unless the user already asked for it.
1. Turn on OpenTelemetry auto-instrumentation for the runtime (HTTP, database, queue clients).
2. Add manual spans only at boundaries the auto layer misses: a job handler, a queue consumer, a slow business step.
3. Name spans and attributes with the semantic conventions (`http.request.method`, `http.route`, `db.system.name`); use the route template, not the raw URL.
4. Propagate context across queues and threads (W3C `traceparent`).
5. Set sampling up front: parent-based with a ratio (for example 10%), keep all errors with Collector tail sampling if a Collector runs.
6. No PII or unbounded values as attributes: no emails, tokens, full URLs with query strings, request bodies (R4).

## Trust check

- Any alert silencing, sampling change or redaction exception in the diff is listed in the report for the user to see.
- A test with an in-memory exporter shows the span tree: parent, child, status, and only allowed attributes.
- One local request shows the same trace id in the logs and in the trace.
- Error spans carry status ERROR and the exception event.

## Exit criteria

- Auto layer on, boundary spans tested, sampling configured, attribute allowlist enforced.

## Evidence to report

- Test command and result; the sampler setting; a sample span (names and attribute keys only).

## Anti-patterns

- Span names with ids in them (`GET /users/123`).
- A span per loop iteration.
- Sampling 100% in production without a budget.
- Putting the request body in an attribute "for debugging".

## Scaffold

A tiny span helper with an attribute allowlist and an in-memory exporter (no library needed), tested. Save as `span.test.mjs`:

**Ran:** `node --test span.test.mjs` (temp dir, Node 26, 8 Dec 2026)
**Result:** exit 0, pass 2 fail 0
**Trust check:** hand mutation: keep every attribute (drop the allowlist) → 1 failed

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

const ALLOWED = new Set(["http.request.method", "http.route", "http.response.status_code", "db.system.name"]);
export function makeTracer(exporter) {
  return async function span(name, attrs, fn, parent) {
    const s = { name, traceId: parent?.traceId ?? randomBytes(16).toString("hex"), spanId: randomBytes(8).toString("hex"),
      parentId: parent?.spanId, attrs: {}, status: "OK" };
    for (const [k, v] of Object.entries(attrs)) if (ALLOWED.has(k)) s.attrs[k] = v;
    try { return await fn(s); } catch (e) { s.status = "ERROR"; s.error = e.constructor.name; throw e; } finally { exporter.push(s); }
  };
}

test("child span shares the trace id and drops disallowed attributes", async () => {
  const out = [];
  const span = makeTracer(out);
  await span("GET /users/:id", { "http.route": "/users/:id", "user.email": "a@b.c" }, (p) =>
    span("db.query", { "db.system.name": "sqlite" }, async () => 1, p));
  const [child, parent] = out;
  assert.equal(child.traceId, parent.traceId);
  assert.equal(child.parentId, parent.spanId);
  assert.deepEqual(parent.attrs, { "http.route": "/users/:id" });
});

test("errors mark the span", async () => {
  const out = [];
  await assert.rejects(makeTracer(out)("job", {}, async () => { throw new TypeError("x"); }));
  assert.equal(out[0].status, "ERROR");
  assert.equal(out[0].error, "TypeError");
});
```
