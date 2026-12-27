---
name: readiness-audit
description: "Use when about to go live: checks runtime, secrets, security, data, monitoring, jobs, release gates, backups and rollback, read-only. Ends in READY, READY WITH NOTES or NOT READY."
argument-hint: "[service or deploy target]"
---
# Launch readiness audit

Subject: $ARGUMENTS

Reads and reports. Fixes nothing, deploys nothing.

## When to use

- Before a first launch or a risky go-live.
- To confirm health, restore and rollback of something already running.

## Not for

- One change before merge: use final-review.
- Speed only: use performance-audit.
- Running the deploy.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| target | {deploy target}, health endpoint, rollback steps, backup location |
| roles | none |
| gate | hands-off while reading; per-action for any command against a live system |
| isolation | none |

1. Read deploy guides, runbooks, environment notes and earlier audits.
2. Identify the target (containers, orchestrator, serverless, platform service, static hosting, plain process) and the service boundaries. If you cannot, stop and ask.
3. Read runtime configuration by name only: orchestration files, start scripts, how development and production settings switch, front-end build settings, environment variable names. Never read, print or store a secret value.
4. Check health first: all services up, recent logs, health endpoints. A dead service changes the meaning of every later result.
5. Go through all eight categories; mark each "checked, how", "not checked, why" or "not applicable, why". The last needs evidence that the part does not exist, such as a static site with no database, workers or jobs.

| Category | Check |
|---|---|
| Runtime | web, API, database, cache and workers start and answer; health checks cover each; in-flight requests finish on shutdown; restart policy |
| Secrets and config | production flag on; required variables documented; nothing committed; production values differ from development; no default that fails open |
| Security | debug off; HTTPS forced with strict transport security; cross-origin allow list; content security policy; http-only, secure, same-site cookies; admin and internal routes not public; critical dependency advisories |
| Data | no pending migrations; each checked for data loss and long locks; indexes on filter and sort columns; connection pooling |
| Observability | structured logs, rotated or shipped; errors alert a person; response time, error rate and queue depth watched |
| Jobs | timezone set; timeouts, retries, failed-task store; idempotent; one scheduler or a lock; proof that each job runs |
| Release gates | CI, types, lint, tests (known failures written down), production build, bundle within limit, framework production check |
| Recovery | a restore actually tested; rollback of code and of a failed migration written down |

Check secrets without reading them: the user compares production and development values and reports only same or different, and a secret scanner run with redacted output reports file and line only for anything committed. Without these, that check is not checked.

6. Add the cards for the deploy shape you found.

| Shape | Also check |
|---|---|
| Containers | image from the current commit; health check defined; restart policy; volumes for kept data; no secrets in layers; memory limits; startup waits for dependencies |
| Serverless | cold start and timeout against budget; database connections under fan-out; no local disk or memory state; variables per environment; idempotent handlers |
| Workers | broker persistence; late acknowledgement for must-not-lose tasks; time limits; failed set watched; single scheduler; restart on deploy |
| Static and CDN | build matches commit; long cache for hashed assets, short for HTML; invalidation; page fallback and real not-found status; no secrets in public variables; domain and certificate |
| Plain server | supervisor and start on boot; proxy timeouts and body limits; pinned runtime; signal handling; log rotation; unprivileged user |

7. Use production-like values, since development values hide failures. A check that needs them and cannot be run safely is given to the user as a command to run; it stays "not checked" until the output is back. Never write to production.
8. Report blockers first. Rank: blocker (unsafe or unverifiable launch), high (data, security or uptime exposed), medium (fragile or limits growth), low (docs, finish). Each finding: files, what is wrong, fix, the check that proves it.
9. Give one verdict. NOT READY: an open blocker, or an unchecked category that could hide one. READY WITH NOTES: no blocker, risks listed. READY: every category checked or not applicable, nothing above low.
10. Hand blockers to a fixing run or the deploy procedure.

## Stops

- Target unknown.
- A check can only be done by writing to production.

## Done means

- A category table with status and evidence, then blockers, risks, cleanup, not checked, verdict.
- Missing project thresholds (bundle size, latency, log retention) appear as findings.
- Lessons go to the project's wrap-up.

## Failure modes

- Only the web process has a health check while workers and scheduler are dead.
- A backup that was never restored counts as a backup.
- Scheduled jobs send twice, or never.
- A category silently left out of a READY verdict.
