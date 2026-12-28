# Post-release: on-call runbooks

Shared rules: [_safety.md](../references/_safety.md) · [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- A new alert is added, or a release changes what an existing alert means.
- An alert fired and the responder did not know what to do.

## Skip when

- No alerting exists yet (start with [post-monitoring.md](post-monitoring.md)).
- The alert is informational only; make it a ticket or delete it instead of writing a runbook.

## Steps

0. Check `kubectl config current-context` and the terraform workspace before any cluster or state command; if it looks like production or is unknown, skip the step and report it as not run. Live-cluster or state commands need a named non-production context that the user's request already allows; without it, skip them and report it.
0. Use only tools, dependencies and config the repo already has, unless the user asked for this technique. If a tool is absent, report "not run: tool absent" and go on.
0. npx, uvx or docker only for tools already pinned in the repo's lockfile or config, or images already present locally. Any download (first-time npx or uvx fetch, docker pull, a profiler install) is skipped and reported, unless the user already asked for it.
1. One runbook per alert, linked from the alert itself.
2. Each runbook has: symptom (what users see), dashboard link, first checks, mitigation steps, the rollback command written for a human to run, escalation, and an owner team.
3. Steps are concrete commands or clicks. "Investigate" is never a step.
4. The agent writes runbooks; it never runs the mitigation or rollback (R1).
5. Review alert noise monthly: alerts that fired without action are tuned or deleted. Any alert silencing in a diff is listed and never dropped silently. Don't delete or tune alerts, dashboards or thresholds unless the user asked for it.

## Trust check

- Any alert silencing, sampling change or redaction exception in the diff is listed in the report for the user to see.
- A lint check proves every alert has a runbook with all required fields and no bare "investigate".
- The rollback command is written, never run by the agent. A dry-run (for example `helm rollback --dry-run`) only against a named non-production context with the user's OK for that run; otherwise mark it "not run".
- The owner exists in the team list.

## Exit criteria

- Every alert in the diff has a runbook that passes the lint.

## Evidence to report

- Lint command and result; alert-to-runbook map; noise stats (fires, actions) if available.

## Anti-patterns

- "Investigate and fix" as the only step.
- Runbooks with no rollback, or a rollback the agent runs itself.
- Alerts with no owner.
- Keeping noisy alerts "just in case".

## Scaffold

A runbook filled for a sample alert, and a lint for it. Save as `runbook.test.mjs`:

**Ran:** `node --test runbook.test.mjs` (temp dir, Node 26, 8 Dec 2026)
**Result:** exit 0, pass 2 fail 0
**Trust check:** hand mutation: the "investigate" pattern never matches → 1 failed
**Not run:** tool absent (helm; and no non-production context or OK)

```js
import { test } from "node:test";
import assert from "node:assert/strict";

export const RUNBOOK = {
  alert: "CheckoutErrorBudgetFastBurn",
  owner: "payments-team",
  symptom: "Checkout returns errors for more than 7% of requests; users cannot pay.",
  dashboard: "https://grafana.example.test/d/checkout-slo",
  checks: ["Open the dashboard: is the error spike on one route or all?", "Compare the spike start with the last deploy marker."],
  mitigation: ["If it started with a deploy: roll back (below).", "If the payment provider is down: set flag checkout.fallback_queue=on in the flag UI."],
  rollback: "helm rollback checkout 0 -n shop   # a human runs this; 0 = previous revision",
  escalation: "Page payments-team secondary after 15 minutes.",
};
const REQUIRED = ["alert", "owner", "symptom", "dashboard", "checks", "mitigation", "rollback", "escalation"];
export function lintRunbook(rb) {
  const missing = REQUIRED.filter((k) => !rb[k] || (Array.isArray(rb[k]) && !rb[k].length));
  const vague = [...(rb.checks ?? []), ...(rb.mitigation ?? [])].filter((s) => /^\s*investigate\b/i.test(s));
  return { missing, vague };
}

test("the sample runbook passes", () => {
  assert.deepEqual(lintRunbook(RUNBOOK), { missing: [], vague: [] });
});

test("the lint catches a vague or incomplete runbook", () => {
  const r = lintRunbook({ alert: "X", mitigation: ["Investigate the issue"] });
  assert.ok(r.missing.includes("rollback") && r.missing.includes("owner"));
  assert.equal(r.vague.length, 1);
});
```
