# Post-release: audit trail and drift

Shared rules: [_safety.md](../references/_safety.md) · [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- Admin actions, permission changes, data exports or money moves ship.
- Compliance needs "who did what, when".
- Infrastructure is managed as code and may drift from the repo.

## Skip when

- No privileged or sensitive actions exist in the change.
- The platform already writes the audit event for this action (check, do not assume).

## Steps

0. Check `kubectl config current-context` and the terraform workspace before any cluster or state command; if it looks like production or is unknown, skip the step and report it as not run. Live-cluster or state commands need a named non-production context that the user's request already allows; without it, skip them and report it.
0. Use only tools, dependencies and config the repo already has, unless the user asked for this technique. If a tool is absent, report "not run: tool absent" and go on.
0. npx, uvx or docker only for tools already pinned in the repo's lockfile or config, or images already present locally. Any download (first-time npx or uvx fetch, docker pull, a profiler install) is skipped and reported, unless the user already asked for it.
1. Emit an audit event for each sensitive action: actor, action, target, time, result, request or trace id. Not the payload.
2. Store it append-only: no update or delete path in code; a hash chain or a write-once store makes tampering visible.
3. Test it: one test per action proves the event is written; one proves an edit to an old entry is detected.
4. Drift: `terraform plan -detailed-exitcode` (exit 2 = drift), only with the user's OK and read-only credentials the human provides; never read credentials from secret stores. Never `apply` (R2). Report the drift; a human fixes it.
5. Audit events never carry secrets; actor is an id, not an email, unless policy says so (R4).

## Trust check

- Any alert silencing, sampling change or redaction exception in the diff is listed in the report for the user to see.
- The tamper test fails if the chain check is removed.
- No code path updates or deletes audit rows (grep for it).
- The drift check ran with plan only and its exit code is reported.

## Exit criteria

- Audit events and tests merged; drift report attached or "not run: no state access".

## Evidence to report

- Test command and result; the list of audited actions; the plan exit code.

## Anti-patterns

- Audit rows in a normal table with UPDATE rights.
- Logging the full request as the audit event.
- Fixing drift with `terraform apply` from an agent.

## Scaffold

A hash-chained, append-only audit log with tests for who/what/when and tamper detection. Save as `audit.test.mjs`:

**Ran:** `node --test audit.test.mjs` (temp dir, Node 26, 8 Dec 2026)
**Result:** exit 0, pass 2 fail 0
**Trust check:** hand mutation: skip the hash check in `verify` → 1 failed
**Not run:** tool absent (terraform plan)

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

export function auditLog() {
  const rows = [];
  const hash = (r) => createHash("sha256").update(JSON.stringify([r.prev, r.actor, r.action, r.target, r.at])).digest("hex");
  return Object.freeze({
    append(actor, action, target, at = new Date().toISOString()) {
      const r = { prev: rows.at(-1)?.hash ?? "0", actor, action, target, at };
      rows.push(Object.freeze({ ...r, hash: hash(r) }));
    },
    verify: () => rows.every((r, i) => r.hash === hash(r) && r.prev === (i ? rows[i - 1].hash : "0")),
    rows: () => rows.slice(),
    _raw: rows,
  });
}

test("records who, what, when", () => {
  const log = auditLog();
  log.append("user:7", "role.grant", "user:9:admin");
  const [r] = log.rows();
  assert.equal(r.actor, "user:7");
  assert.equal(r.action, "role.grant");
  assert.ok(Date.parse(r.at));
  assert.ok(log.verify());
});

test("an edited old entry is detected", () => {
  const log = auditLog();
  log.append("user:7", "export", "report:1");
  log.append("user:8", "delete", "doc:2");
  log._raw[0] = { ...log._raw[0], actor: "user:1" };
  assert.equal(log.verify(), false);
});
```
