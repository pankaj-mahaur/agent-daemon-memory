# Post-release: structured logs and events

Shared rules: [_safety.md](../references/_safety.md) · [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- New code paths ship and someone must answer "what happened to this request" later.
- Logs are free text today, or lack a trace id.

## Skip when

- A pure library with no runtime of its own; the host app owns logging.
- The repo already has a structured logger with a redaction test; just use it.

## Steps

0. Check `kubectl config current-context` and the terraform workspace before any cluster or state command; if it looks like production or is unknown, skip the step and report it as not run. Live-cluster or state commands need a named non-production context that the user's request already allows; without it, skip them and report it.
0. Use only tools, dependencies and config the repo already has, unless the user asked for this technique. If a tool is absent, report "not run: tool absent" and go on.
0. npx, uvx or docker only for tools already pinned in the repo's lockfile or config, or images already present locally. Any download (first-time npx or uvx fetch, docker pull, a profiler install) is skipped and reported, unless the user already asked for it.
1. Emit one JSON object per line. One wide event per request or job: route, status, duration, outcome, and the trace id.
2. Take the trace id from the active trace context (or the incoming header); create one if missing.
3. Redact by allowlist: list the keys that may be logged; replace every other value with `[redacted]` (R4). Denylists miss new fields.
4. Keep user ids, emails, IPs and full URLs with query strings out of logs unless the policy names them.
5. Write a test that feeds a secret and a PII field into the logger and asserts they are not in the output.

## Trust check

- Any alert silencing, sampling change or redaction exception in the diff is listed in the report for the user to see.
- The redaction test fails if the allowlist is removed (try it once).
- Every line parses as JSON and has a trace id.
- Error events keep the error class only; messages can carry PII.

## Exit criteria

- Logger, allowlist and redaction test merged; the test is green.

## Evidence to report

- Test command and pass count; the allowlist; one sample line.

## Anti-patterns

- `console.log(req)` or logging whole objects.
- A denylist of "password" as the only redaction.
- Many tiny log lines instead of one wide event.
- Log levels used as a switch to hide secrets.

## Scaffold

A JSON logger with an allowlist and a test that proves redaction. Save as `log.test.mjs`:

**Ran:** `node --test log.test.mjs` (temp dir, Node 26, 8 Dec 2026)
**Result:** exit 0, pass 3 fail 0
**Trust check:** hand mutation: log every value instead of the allowlist → 1 failed

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

const ALLOW = new Set(["event", "route", "status", "duration_ms", "trace_id"]);
export function logEvent(fields, write = (s) => process.stdout.write(s + "\n")) {
  const out = { ts: new Date().toISOString(), trace_id: fields.trace_id ?? randomBytes(16).toString("hex") };
  for (const [k, v] of Object.entries(fields)) {
    if (k === "error") out.error_class = v?.constructor?.name ?? "Error"; // class only: messages can carry PII
    else out[k] = ALLOW.has(k) ? v : "[redacted]";
  }
  write(JSON.stringify(out));
}

test("secrets and PII never reach the output", () => {
  let line = "";
  logEvent({ event: "login", status: 401, password: "hunter2", email: "a@b.c", token: "tok_123" }, (s) => (line = s));
  for (const secret of ["hunter2", "a@b.c", "tok_123"]) assert.ok(!line.includes(secret), secret);
  const obj = JSON.parse(line);
  assert.equal(obj.password, "[redacted]");
  assert.match(obj.trace_id, /^[0-9a-f]{32}$/);
});

test("errors keep the class, not the message", () => {
  let line = "";
  logEvent({ event: "signup", error: new TypeError("bad email a@b.c") }, (s) => (line = s));
  assert.ok(!line.includes("a@b.c"));
  assert.equal(JSON.parse(line).error_class, "TypeError");
});

test("a given trace id is kept", () => {
  let line = "";
  logEvent({ event: "x", trace_id: "abc" }, (s) => (line = s));
  assert.equal(JSON.parse(line).trace_id, "abc");
});
```
