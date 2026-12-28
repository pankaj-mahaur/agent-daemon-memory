# Release: exception tracking

Shared rules: [_safety.md](../references/_safety.md) · [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- A service adds or changes error tracking (Sentry or a similar SDK). Unverified tool names: probe at runtime.
- A release needs errors tied to its version.

## Skip when

- The repo has no tracker and nobody asked for one.

## Steps

1. Init once, early, with `environment` and `release` set (release = the build's version or commit SHA). DSN comes from env, never from code.
2. Keep `sendDefaultPii: false`.
3. Add a `beforeSend` hook that scrubs secrets and PII: auth headers, cookies, request bodies, tokens, emails, IPs.
4. Unit-test the scrub function with a fake event, without the SDK.
5. Through the remote gate below, in a named staging project, send one test event and read it in the tracker: it shows environment and release, and nothing sensitive.
6. Upload source maps or debug files for the release in CI, not from the agent.

- Remote gate: validate client-side only by default. Anything that contacts a cluster, registry, monitoring backend, error tracker, flag service or cloud API needs a named non-prod target and a per-run user OK. Check the target first: `kubectl config current-context` for clusters, the Prometheus URL, the tracker org/project, the flag service environment key. If it looks like prod or is unknown, skip the step and report it as not run.
- Never read or use prod credentials or secrets; DSNs, tokens and keys stay in env and out of logs and reports.
- If a tool named here is absent, report `not run: tool absent` and go on. Do not add a tool, dependency or config on your own. Use npx, uvx or docker only for tools already pinned in the repo's lockfile or config, or images already present locally; any download (first npx/uvx fetch, docker pull, a promtool or kubeconform binary) is skipped and reported, unless the user already asked for it.

## Trust check

- The scrub test asserts each sensitive value is absent from the output, not just that a key was renamed.
- The staging test event was read back, not only sent.
- Sample rates are set on purpose, not left at defaults that drop or flood.
- Any loosened or tuned threshold, deleted or silenced alert, or flipped flag default in the diff is listed in the report for the user to see.

## Exit criteria

- Scrub tests pass; init sets environment and release with PII off; staging event checked clean.

## Evidence to report

- Test command and result line, init options (no DSN value), staging event check result or why it was not run.

## Anti-patterns

- `sendDefaultPii: true` to "get more context".
- Logging the DSN or a whole event to the console.
- Sending a test event to the production project.
- A `beforeSend` that only covers top-level keys.

## Scaffold

Scrub function for `beforeSend`, tested in plain node without the SDK. Staging test event: not run (no staging project).

**Ran:** `node --test scrub.test.mjs` (Node 26, temp folder, no SDK)
**Result:** 1 passed, 0 failed
**Trust check:** planted bug (IP replace removed from the scrubber): 1 failed, `10.0.0.4` named in the message.

```js
// scrub.mjs
const SECRET_KEYS = /pass(word)?|secret|token|authorization|cookie|api[-_]?key|email|phone|remote_addr|x-forwarded-for|x-real-ip|ip_address/i;
const IP = /\b\d{1,3}(\.\d{1,3}){3}\b/g;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/g;
function clean(v, depth = 0) {
  if (depth > 8) return "[depth]";
  if (typeof v === "string") return v.replace(EMAIL, "[email]").replace(IP, "[ip]");
  if (Array.isArray(v)) return v.map((x) => clean(x, depth + 1));
  if (v && typeof v === "object") {
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = SECRET_KEYS.test(k) ? "[redacted]" : clean(x, depth + 1);
    return out;
  }
  return v;
}
// Sentry.init({ dsn: process.env.SENTRY_DSN, environment, release, sendDefaultPii: false, beforeSend: scrubEvent }) (probe at runtime)
export function scrubEvent(event) {
  const e = clean(event);
  if (e.user) e.user = e.user.id ? { id: e.user.id } : undefined;
  if (e.request) { delete e.request.cookies; delete e.request.data; }
  return e;
}
```

```js
// scrub.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { scrubEvent } from "./scrub.mjs";
test("scrubs secrets, PII and request bodies", () => {
  const ev = { message: "login failed for a@b.co", user: { id: "u1", email: "a@b.co", ip_address: "10.0.0.1" },
    request: { headers: { Authorization: "Bearer x", "X-Forwarded-For": "10.0.0.3", accept: "json" }, cookies: "s=1", data: { password: "p" },
      env: { REMOTE_ADDR: "10.0.0.2" } , url: "https://x/?from=10.0.0.4" },
    extra: { apiKey: "k", nested: [{ token: "t" }] } };
  const out = JSON.stringify(scrubEvent(ev));
  for (const bad of ["a@b.co", "Bearer x", "10.0.0.1", "10.0.0.2", "10.0.0.3", "10.0.0.4", "s=1", '"p"', '"k"', '"t"']) assert.ok(!out.includes(bad), bad);
  assert.ok(out.includes("json"));
});
```
