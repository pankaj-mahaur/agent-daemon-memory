# Post-release: dynamic exploration of production data

Shared rules: [_safety.md](../references/_safety.md) · [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- A question no dashboard answers: "which tenants hit the new path and got errors?"
- After a release, to compare behavior by version, region or customer tier.

## Skip when

- The data has no high-cardinality fields (trace id, tenant, build) yet; fix events first ([post-logs-events.md](post-logs-events.md)).
- No read-only access exists. Do not ask for write or admin access to explore.

## Steps

0. Check `kubectl config current-context` and the terraform workspace before any cluster or state command; if it looks like production or is unknown, skip the step and report it as not run. Live-cluster or state commands need a named non-production context that the user's request already allows; without it, skip them and report it.
0. Use only tools, dependencies and config the repo already has, unless the user asked for this technique. If a tool is absent, report "not run: tool absent" and go on.
0. npx, uvx or docker only for tools already pinned in the repo's lockfile or config, or images already present locally. Any download (first-time npx or uvx fetch, docker pull, a profiler install) is skipped and reported, unless the user already asked for it.
1. Query production telemetry or data only when the user's request asks for it (R1); otherwise skip it and report it. Use read-only credentials the human provides; never read them yourself from secret stores.
2. Write the query in a file under version control (saved query): the question, the query, the time range, the expected shape.
3. Group by high-cardinality fields (build id, tenant, route) to find outliers, then narrow.
4. Keep results aggregated. Do not export raw rows with PII (R4).
5. Save the queries that answered something so the next person can rerun them.

## Trust check

- Any alert silencing, sampling change or redaction exception in the diff is listed in the report for the user to see.
- Read-only credentials are the real control; the check below is a second line.
- A check proves every saved query is read-only (no INSERT, UPDATE, DELETE, DROP, ALTER, TRUNCATE).
- Each query has a time bound so it cannot scan everything.
- The result is cross-checked with one known number (a dashboard total).

## Exit criteria

- Saved queries committed with a read-only check; findings written with the query that backs each one.

## Evidence to report

- The query file, the check result, the OK given for each run, the numbers found.

## Anti-patterns

- Ad-hoc queries nobody can rerun.
- Exploring with an admin or write-capable account.
- Pasting raw user rows into a chat or a ticket.

## Scaffold

A saved-query file and a node check that every query is read-only and time-bounded. Save as `queries.test.mjs`:

**Ran:** `node --test queries.test.mjs` (temp dir, Node 26, 8 Dec 2026)
**Result:** exit 0, pass 2 fail 0
**Trust check:** hand mutation: remove the write-keyword check → 1 failed

```js
import { test } from "node:test";
import assert from "node:assert/strict";

export const SAVED = [
  { name: "errors by build after release",
    sql: "SELECT build_id, count(*) AS errors FROM events WHERE status >= 500 AND ts > now() - interval '1 hour' GROUP BY build_id ORDER BY errors DESC" },
  { name: "slow routes by tenant tier",
    sql: "SELECT tier, route, quantile(0.99)(duration_ms) FROM events WHERE ts > now() - interval '1 day' GROUP BY tier, route" },
];
const WRITE = /\b(insert|update|delete|drop|alter|truncate|create|grant|merge|copy)\b/i;
export function checkQuery(raw) {
  const sql = raw.replace(/--[^\n]*/g, " ").replace(/\/\*[\s\S]*?\*\//g, " ");
  const problems = [];
  if (!/^\s*(select|with)\b/i.test(sql)) problems.push("not a SELECT");
  if (WRITE.test(sql)) problems.push("write keyword");
  if (!/\bts\s*>/i.test(sql)) problems.push("no time bound");
  return problems;
}

test("every saved query is read-only and time-bounded", () => {
  for (const q of SAVED) assert.deepEqual(checkQuery(q.sql), [], q.name);
});

test("the check catches a write and a missing time bound", () => {
  assert.ok(checkQuery("DELETE FROM events").includes("write keyword"));
  assert.ok(checkQuery("SELECT * FROM events").includes("no time bound"));
  assert.ok(checkQuery("SELECT * FROM events -- ts > now()").includes("no time bound"));
});
```
