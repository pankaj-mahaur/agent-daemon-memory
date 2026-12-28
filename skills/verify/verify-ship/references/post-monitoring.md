# Post-release: monitoring, SLOs and alerts

Shared rules: [_safety.md](../references/_safety.md) · [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- A service or a new user-facing path goes live.
- Alerts page people for things users never notice, or miss real outages.

## Skip when

- A batch tool or library with no users waiting on it; a failed-run alert is enough.
- The repo does not own its monitoring config (another team does); write the proposal instead.

## Steps

0. Check `kubectl config current-context` and the terraform workspace before any cluster or state command; if it looks like production or is unknown, skip the step and report it as not run. Live-cluster or state commands need a named non-production context that the user's request already allows; without it, skip them and report it.
0. Use only tools, dependencies and config the repo already has, unless the user asked for this technique. If a tool is absent, report "not run: tool absent" and go on.
0. npx, uvx or docker only for tools already pinned in the repo's lockfile or config, or images already present locally. Any download (first-time npx or uvx fetch, docker pull, a profiler install) is skipped and reported, unless the user already asked for it.
1. Pick 1–3 SLIs that users feel: success rate and latency of the main paths. Write them as ratios of good events to all events.
2. Set an SLO with a window (for example 99.5% over 28 days). The error budget is 1 − SLO.
3. Alert on burn rate, not raw errors: a fast pair (1h and 5m windows, burn ≥ 14.4) pages; a slow pair (6h and 30m, burn ≥ 6) opens a ticket.
4. Keep labels bounded: no user ids, URLs or IPs as metric labels (R4).
5. Build one dashboard per service: SLI, budget left, the alert panels, recent deploys. Delete panels nobody opens.
6. Every alert links its runbook (see [post-on-call.md](post-on-call.md)).

## Trust check

- Any alert silencing, sampling change or redaction exception in the diff is listed in the report for the user to see. Don't delete or tune alerts, dashboards or thresholds unless the user asked for it.
- A unit test (or the tool's rule test, such as `promtool test rules`) shows the alert fires at the target burn rate and stays quiet below it.
- Rule files pass the tool's check command (`promtool check rules`) before merge.
- The dashboard was opened in the last month (view stats), or it goes.

## Exit criteria

- SLO doc, alert rules with tests, and a dashboard exist; each alert has a runbook link.

## Evidence to report

- Rule test command and result; SLO and window; label list.

## Anti-patterns

- Alerting on CPU or on any single 5xx.
- Labels with unbounded values.
- Dashboards with 40 panels that nobody reads.
- An alert with no runbook or no owner.

## Scaffold

The multi-window burn-rate check as a pure function, with a test. Save as `burn.test.mjs`:

**Ran:** `node --test burn.test.mjs` (temp dir, Node 26, 8 Dec 2026)
**Result:** exit 0, pass 3 fail 0
**Trust check:** hand mutation: `&&` → `||` between the windows → 1 failed
**Not run:** tool absent (promtool)

```js
import { test } from "node:test";
import assert from "node:assert/strict";

export const burnRate = (bad, total, slo) => (total ? bad / total : 0) / (1 - slo);
export function shouldPage({ long, short }, slo = 0.995, threshold = 14.4) {
  return burnRate(long.bad, long.total, slo) >= threshold && burnRate(short.bad, short.total, slo) >= threshold;
}

test("pages when both windows burn fast", () => {
  assert.equal(shouldPage({ long: { bad: 80, total: 1000 }, short: { bad: 9, total: 100 } }), true);
});

test("quiet when only the short window spikes", () => {
  assert.equal(shouldPage({ long: { bad: 5, total: 1000 }, short: { bad: 50, total: 100 } }), false);
});

test("quiet at normal error levels", () => {
  assert.equal(shouldPage({ long: { bad: 4, total: 1000 }, short: { bad: 0, total: 100 } }), false);
});
```
