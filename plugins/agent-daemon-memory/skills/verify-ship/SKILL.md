---
name: verify-ship
description: "Use when a change is deploy/release/rollout work: k8s/helm/terraform/Docker change, feature flag, canary, monitoring/alerts/SLO, logging/tracing/Sentry, load/soak/chaos test, traffic shaping or mirroring, A/B test, profiling, RUM, audit events, runbook/on-call. Verifies a change on its way to and in production without touching production: writes and dry-runs manifests, scripts and policies locally, and hands every live action to a human."
when_to_use: "Before saying a deploy config, Dockerfile, chart or plan is valid; when a change adds or edits a flag, alert, dashboard, SLO, log field, span, error tracker or rollout step; when someone asks for a load, soak, chaos, canary, shadow or tap-compare test; when writing a runbook or on-call note."
disable-model-invocation: true
user-invocable: false
license: MIT
---

# Verify ship

Check that a change is safe to deploy, release and run. This skill never
touches production. It writes files, runs them locally or as a dry run, and
reports what a human still has to do.

## HARD SAFETY (read first, applies to every technique)

Full rules with forbidden-command examples: [references/_safety.md](references/_safety.md).

- **R1 No production.** Never deploy, shift traffic, or run load or chaos
  against production. Never read credentials, secret stores or anything from
  production (`~/.aws/credentials`, `kubectl get secret`, `.env.production`):
  no OK makes that allowed. Writing manifests and scripts is fine. An action
  on a shared non-prod environment (staging) needs a per-run OK: the
  user's own request already names it. Without one, skip it, report
  `not run: needs OK` and go on; never stop to ask.
  Before any command that leaves this machine, check where it goes
  (`kubectl config current-context`, `terraform workspace show`,
  `docker context show`); if it looks like prod or is unknown, skip the step and report it as not run.
- **R2 Offline checks first.** Fully offline: kubeconform, `helm template`,
  `helm lint`, `terraform fmt -check`, k6 against a local stub. Anything that
  contacts a cluster, registry, state backend or cloud API needs a named
  non-prod context and a per-run OK: that includes `kubectl apply
  --dry-run=client` (it still calls the API server), `--dry-run=server`,
  `terraform plan`, `helm diff`. See R2b in the safety file.
- **R3 Safe defaults.** Flags default off, chaos scoped to one namespace with
  a duration, load scripts default to a `localhost` base URL and low VUs,
  mirroring at 10% or less.
- **R4 No secrets or PII** in logs, metrics, traces or reports. No user ids,
  URLs or IPs as metric labels.
- **R5 Report** files changed, each command with its exit code, what was not
  run and why, and which steps need a human.
- **Scaffolds on request only.** Write a technique's scaffold into the repo
  only when the user asked for that technique. Otherwise list the suggested
  scaffold in the summary.
- **No new tools on your own.** If a tool is absent, report
  `not run: tool absent` and go on. `npx`, `uvx` or `docker run` only for a
  tool already pinned in the repo's lockfile or config, or an image already
  present locally. Any download (a first `npx`/`uvx` fetch, a `docker pull`)
  is skipped and reported, unless the user already asked for it. Never add a dependency or config file unasked.
- **No silent loosening.** Any new suppression, policy exception or looser
  threshold goes in the report for the user to see.

## Engine first

If the verification engine is installed
(`<plugin>/server/verify.mjs` in the Claude Code plugin, where `<plugin>` is the folder this file's `skills/` is in: you read it as `<plugin>/skills/verify-ship/SKILL.md`; `dist/bin/verify.mjs` in the installed npm package), use it before doing anything by hand:

- `node <engine>/verify.mjs plan` shows which techniques the diff needs and why.
- `node <engine>/verify.mjs run` runs the local, safe ones and writes one summary.

Shared rules on running checks and on evidence:
[../verify-tests/references/_core.md](../verify-tests/references/_core.md) and
[../verify-tests/references/_evidence.md](../verify-tests/references/_evidence.md).

## Router

Pick the technique for the change, then open its reference. Each reference
has the same sections: When, Skip when, Steps, Trust check, Exit criteria,
Evidence to report, Anti-patterns, Scaffold.

### Deploy (before traffic)

| Technique | Use when | Reference |
|---|---|---|
| Integration | code talks to a real DB, queue or service | [references/deploy-integration.md](references/deploy-integration.md) |
| Tap compare | a rewrite must give the same answers as the old path | [references/deploy-tap-compare.md](references/deploy-tap-compare.md) |
| Load | latency or throughput claim, new hot endpoint | [references/deploy-load.md](references/deploy-load.md) |
| Shadowing | mirror live-like traffic to a new version | [references/deploy-shadowing.md](references/deploy-shadowing.md) |
| Config tests | k8s, helm, terraform or Dockerfile change | [references/deploy-config.md](references/deploy-config.md) |
| Soak | leaks or slow drift over hours | [references/deploy-soak.md](references/deploy-soak.md) |

### Release (traffic moves)

| Technique | Use when | Reference |
|---|---|---|
| Canary | gradual rollout with automatic analysis | [references/release-canary.md](references/release-canary.md) |
| Monitoring | new or changed alerts and dashboards | [references/release-monitoring.md](references/release-monitoring.md) |
| Traffic shaping | weights, rate limits, circuit breakers | [references/release-traffic-shaping.md](references/release-traffic-shaping.md) |
| Feature flags | code ships dark behind a flag | [references/release-feature-flags.md](references/release-feature-flags.md) |
| Exception tracking | error tracker setup or change | [references/release-exception-tracking.md](references/release-exception-tracking.md) |

### Post-release (prepare files; a human runs it in prod)

| Technique | Use when | Reference |
|---|---|---|
| Teeing | copy requests to a side sink for analysis | [references/post-teeing.md](references/post-teeing.md) |
| Profiling | CPU or memory question in a running service | [references/post-profiling.md](references/post-profiling.md) |
| Logs and events | new log lines or business events | [references/post-logs-events.md](references/post-logs-events.md) |
| Chaos | prove the system survives a failure | [references/post-chaos.md](references/post-chaos.md) |
| Monitoring (SLO) | SLOs and burn-rate alerts | [references/post-monitoring.md](references/post-monitoring.md) |
| A/B tests | compare variants on a metric | [references/post-ab-tests.md](references/post-ab-tests.md) |
| Tracing | spans across service boundaries | [references/post-tracing.md](references/post-tracing.md) |
| Dynamic exploration | ad hoc read-only queries on telemetry | [references/post-dynamic-exploration.md](references/post-dynamic-exploration.md) |
| RUM | real-user monitoring in the browser or app | [references/post-rum.md](references/post-rum.md) |
| Auditing | audit trail or infra drift | [references/post-auditing.md](references/post-auditing.md) |
| On-call | runbooks and alert ownership | [references/post-on-call.md](references/post-on-call.md) |

## How to work

1. Name the techniques the change needs (usually one to three). Say why the
   others are skipped.
2. For each one, follow its reference: local or dry-run steps only.
3. Prefer the repo's own scripts, configs and pinned tool versions. Read a
   tool's `--help` before using a flag you have not seen in this repo.
4. Never report a pass you did not see. A tool that is absent is
   `not run: tool absent`, not a pass.
5. End with the R5 report.

## Report template

```
Techniques: <list> (skipped: <list + reason>)
Files changed: <paths>
Ran: <command> -> exit <code>, <one result line>
Not run: <command or step> -- <reason: tool absent / needs shared env / needs OK>
Needs a human: <apply, promote, enable, sign-off ...>
Loosened: <new suppressions, policy exceptions, looser thresholds>
Suggested scaffolds (not written): <technique -> file>
```
