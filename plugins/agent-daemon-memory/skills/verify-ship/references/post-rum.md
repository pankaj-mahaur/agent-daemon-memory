# Post-release: real user monitoring (RUM)

Shared rules: [_safety.md](../references/_safety.md) · [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- A web or mobile UI ships and lab numbers (Lighthouse, local runs) may not match real devices and networks.
- Users report "slow" or "broken" and the server side looks fine.

## Skip when

- No consent or privacy sign-off yet; write the setup but leave it off.
- An internal tool with a few users; ask them instead.

## Steps

0. Check `kubectl config current-context` and the terraform workspace before any cluster or state command; if it looks like production or is unknown, skip the step and report it as not run. Live-cluster or state commands need a named non-production context that the user's request already allows; without it, skip them and report it.
0. Use only tools, dependencies and config the repo already has, unless the user asked for this technique. If a tool is absent, report "not run: tool absent" and go on.
0. npx, uvx or docker only for tools already pinned in the repo's lockfile or config, or images already present locally. Any download (first-time npx or uvx fetch, docker pull, a profiler install) is skipped and reported, unless the user already asked for it.
1. Get a privacy and consent sign-off before collection starts: what is sent, where, retention, cookie banner rules. A human signs it off.
2. Collect Core Web Vitals (LCP, INP, CLS) and JS errors with release and route template; use the `web-vitals` library or the vendor SDK.
3. Session replay, if used: mask all text and inputs by default, block media; unmask only named safe elements.
4. Sample: for example 10% of sessions for vitals, 1% or less for replay.
5. Strip query strings and fragments from URLs; no user ids or emails in events (R4).
6. Ship it off by default and consent-gated (R3); enabling it is a human step.

## Trust check

- Any alert silencing, sampling change or redaction exception in the diff is listed in the report for the user to see.
- A test shows the event payload has no raw input values, emails or query strings.
- Masking defaults are on in the committed config (grep the config for the mask flags).
- Sampling is set and below 100%.

## Exit criteria

- Config committed with masking on and sampling set; scrub test green; sign-off recorded or marked pending.

## Evidence to report

- Test result, config lines for masking and sampling, the sign-off link or "pending".

## Anti-patterns

- Replay with masking off "to debug faster".
- Full URLs with tokens in query strings sent to a vendor.
- Turning on collection before consent.
- Comparing p50 only; real pain is in p75 and p95.

## Scaffold

A beacon scrubber run before any event leaves the browser, tested in node. Save as `rum.test.mjs`:

**Ran:** `node --test rum.test.mjs` (temp dir, Node 26, 8 Dec 2026)
**Result:** exit 0, pass 3 fail 0
**Trust check:** hand mutation: drop the id-segment pattern → 2 failed

```js
import { test } from "node:test";
import assert from "node:assert/strict";

const EMAIL = /[^\s@/]+@[^\s@/]+\.[^\s@/]+/;
const ID_SEG = /^(\d+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{16,})$/i;
export function scrub(event, { sampleRate = 0.1, rng = Math.random } = {}) {
  if (rng() >= sampleRate) return null;
  const u = new URL(event.url);
  return { name: event.name, value: event.value, release: event.release,
    url: u.origin + u.pathname.split("/").map((seg) => (ID_SEG.test(seg) || EMAIL.test(decodeURIComponent(seg)) ? ":id" : seg)).join("/"),
    message: event.message?.replace(new RegExp(EMAIL, "g"), "[email]") };
}

test("drops query strings, ids and emails", () => {
  const e = scrub({ name: "error", url: "https://app.test/orders/123?token=abc#x", message: "bad input for a@b.co", release: "1.4.0" }, { rng: () => 0 });
  assert.equal(e.url, "https://app.test/orders/:id");
  assert.equal(e.message, "bad input for [email]");
  assert.ok(!JSON.stringify(e).includes("abc"));
});

test("scrubs UUID, hex and email path segments", () => {
  const e = scrub({ name: "LCP", url: "https://app.test/u/a@b.co/doc/3f2b8c1e-1a2b-4c3d-8e9f-0123456789ab/v/deadbeefdeadbeef" }, { rng: () => 0 });
  assert.equal(e.url, "https://app.test/u/:id/doc/:id/v/:id");
});

test("sampling drops most events", () => {
  let kept = 0;
  for (let i = 0; i < 10000; i++) if (scrub({ name: "LCP", url: "https://app.test/" })) kept++;
  assert.ok(kept > 800 && kept < 1200, String(kept));
});
```
