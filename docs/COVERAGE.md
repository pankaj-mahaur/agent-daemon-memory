# Verification coverage

Every technique of the testing chart (pre-production → deploy → release → post-release), the skill and reference file that carries it, who can run it, and its status. The user guide is [verification.md](verification.md).

Who runs it:

- **agent**: the agent (or the verify engine) runs it locally and reports evidence.
- **agent-scaffold**: the agent writes the script, config or manifest and validates it locally or as a dry run; running it for real needs a human or shared infrastructure.
- **human-infra**: a person or a shared environment does it; the agent hands over a checklist and never claims a pass.

Status: every row has its reference file. **done (P1)**: verify-tests; **done (P2)**: the engine's trust checks (regression red to green, tamper detection) and mutation on changed lines; **done (P4)**: the quality, UI and security packs; **done (P5)**: verify-ship (deploy, release, post-release); **done (P6)**: the router; **done (P3)**: the engine runs Go, Rust and Java/Kotlin (Maven, Gradle) beside JavaScript/TypeScript and Python, the `verify_plan` tool, and lessons from repeated failures (the statuses of the rows below are unchanged: P3 widens what the engine runs, not what the chart covers). Production-side techniques never deploy, shift traffic, or run load or chaos against production; the agent writes and dry-runs, a human applies.

## Router

| Entry | Skill | Who runs it | Status |
|---|---|---|---|
| Plan, route each technique below to its reference, honesty rules, work modes | [`verify-change`](../skills/verify/verify-change/SKILL.md) (commands `verify-plan`, `verify-run`, `verify-trust`, `verify-report`; the read-only `verifier` agent for parallel analysis) | agent | done (P6) |

## Pre-production (19)

| # | Technique | Skill → reference | Who runs it | Status |
|---|---|---|---|---|
| 1 | Unit | verify-tests → [`references/unit.md`](../skills/verify/verify-tests/references/unit.md) | agent | done (P1) |
| 2 | Functional | verify-tests → [`references/functional.md`](../skills/verify/verify-tests/references/functional.md) | agent | done (P1) |
| 3 | Component | verify-tests → [`references/component.md`](../skills/verify/verify-tests/references/component.md) | agent | done (P1) |
| 4 | Regression | verify-tests → [`references/regression.md`](../skills/verify/verify-tests/references/regression.md) | agent | done (P2) |
| 5 | Smoke | verify-tests → [`references/smoke.md`](../skills/verify/verify-tests/references/smoke.md) | agent | done (P1) |
| 6 | Coverage | verify-tests → [`references/coverage.md`](../skills/verify/verify-tests/references/coverage.md) | agent | done (P1) |
| 7 | Mutation | verify-tests → [`references/mutation.md`](../skills/verify/verify-tests/references/mutation.md) | agent | done (P2) |
| 8 | Property-based | verify-tests → [`references/property-based.md`](../skills/verify/verify-tests/references/property-based.md) | agent | done (P1) |
| 9 | Fuzz | verify-tests → [`references/fuzz.md`](../skills/verify/verify-tests/references/fuzz.md) | agent (time-boxed) | done (P1) |
| 10 | Static analysis (incl. lint) | verify-quality → [`references/static-analysis.md`](../skills/verify/verify-quality/references/static-analysis.md) and [`references/lint.md`](../skills/verify/verify-quality/references/lint.md) | agent | done (P4) |
| 11 | Formal methods (light) | verify-quality → [`references/formal-verification.md`](../skills/verify/verify-quality/references/formal-verification.md) | agent (when the tool is installed) | done (P4) |
| 12 | Benchmark | verify-quality → [`references/benchmark.md`](../skills/verify/verify-quality/references/benchmark.md) | agent | done (P4) |
| 13 | Contract | verify-quality → [`references/contract.md`](../skills/verify/verify-quality/references/contract.md) | agent | done (P4) |
| 14 | Performance | verify-quality → [`references/performance.md`](../skills/verify/verify-quality/references/performance.md) | agent-scaffold (local or staging only) | done (P4) |
| 15 | Acceptance | verify-ui → [`references/acceptance.md`](../skills/verify/verify-ui/references/acceptance.md) | agent | done (P4) |
| 16 | UI/UX (visual regression, accessibility, keyboard) | verify-ui → [`references/ui-ux.md`](../skills/verify/verify-ui/references/ui-ux.md) | agent | done (P4) |
| 17 | Usability | verify-ui → [`references/usability.md`](../skills/verify/verify-ui/references/usability.md) | human-infra (checklist handed over) | done (P4) |
| 18 | Penetration | verify-security → [`references/penetration.md`](../skills/verify/verify-security/references/penetration.md) | agent-scaffold (local target, user OK) | done (P4) |
| 19 | Threat modeling | verify-security → [`references/threat-modeling.md`](../skills/verify/verify-security/references/threat-modeling.md) | agent-scaffold (draft for review) | done (P4) |

Flaky tests are not a technique of their own: every reference says to quarantine and report them, never retry to green.

## Deploy (6)

| # | Technique | Skill → reference | Who runs it | Status |
|---|---|---|---|---|
| 20 | Integration | verify-ship → [`references/deploy-integration.md`](../skills/verify/verify-ship/references/deploy-integration.md) | agent (local containers) | done (P5) |
| 21 | Tap compare | verify-ship → [`references/deploy-tap-compare.md`](../skills/verify/verify-ship/references/deploy-tap-compare.md) | agent-scaffold (offline replay; real traffic is human-infra) | done (P5) |
| 22 | Load | verify-ship → [`references/deploy-load.md`](../skills/verify/verify-ship/references/deploy-load.md) | agent-scaffold (1-user smoke against local) | done (P5) |
| 23 | Shadowing | verify-ship → [`references/deploy-shadowing.md`](../skills/verify/verify-ship/references/deploy-shadowing.md) | agent-scaffold (apply is human-infra) | done (P5) |
| 24 | Config tests | verify-ship → [`references/deploy-config.md`](../skills/verify/verify-ship/references/deploy-config.md) | agent | done (P5) |
| 25 | Soak | verify-ship → [`references/deploy-soak.md`](../skills/verify/verify-ship/references/deploy-soak.md) | human-infra (hours, staging) | done (P5) |

## Release (5)

| # | Technique | Skill → reference | Who runs it | Status |
|---|---|---|---|---|
| 26 | Canary | verify-ship → [`references/release-canary.md`](../skills/verify/verify-ship/references/release-canary.md) | agent-scaffold (a human promotes) | done (P5) |
| 27 | Monitoring (release) | verify-ship → [`references/release-monitoring.md`](../skills/verify/verify-ship/references/release-monitoring.md) | agent-scaffold (alert rules checked locally) | done (P5) |
| 28 | Traffic shaping | verify-ship → [`references/release-traffic-shaping.md`](../skills/verify/verify-ship/references/release-traffic-shaping.md) | agent-scaffold (production change is human-infra) | done (P5) |
| 29 | Feature flags | verify-ship → [`references/release-feature-flags.md`](../skills/verify/verify-ship/references/release-feature-flags.md) | agent (both branches tested; default off) | done (P5) |
| 30 | Exception tracking | verify-ship → [`references/release-exception-tracking.md`](../skills/verify/verify-ship/references/release-exception-tracking.md) | agent-scaffold | done (P5) |

## Post-release (11)

| # | Technique | Skill → reference | Who runs it | Status |
|---|---|---|---|---|
| 31 | Teeing | verify-ship → [`references/post-teeing.md`](../skills/verify/verify-ship/references/post-teeing.md) | agent-scaffold (a human enables) | done (P5) |
| 32 | Profiling | verify-ship → [`references/post-profiling.md`](../skills/verify/verify-ship/references/post-profiling.md) | agent (local); production is human-infra | done (P5) |
| 33 | Logs and events | verify-ship → [`references/post-logs-events.md`](../skills/verify/verify-ship/references/post-logs-events.md) | agent (redaction tested) | done (P5) |
| 34 | Chaos | verify-ship → [`references/post-chaos.md`](../skills/verify/verify-ship/references/post-chaos.md) | agent-scaffold (staging only, user OK) | done (P5) |
| 35 | Monitoring (post-release: SLOs, burn rate) | verify-ship → [`references/post-monitoring.md`](../skills/verify/verify-ship/references/post-monitoring.md) | agent-scaffold | done (P5) |
| 36 | A/B testing | verify-ship → [`references/post-ab-tests.md`](../skills/verify/verify-ship/references/post-ab-tests.md) | human-infra (pre-registered metric, privacy review) | done (P5) |
| 37 | Tracing | verify-ship → [`references/post-tracing.md`](../skills/verify/verify-ship/references/post-tracing.md) | agent-scaffold | done (P5) |
| 38 | Dynamic exploration | verify-ship → [`references/post-dynamic-exploration.md`](../skills/verify/verify-ship/references/post-dynamic-exploration.md) | human-infra (saved read-only queries) | done (P5) |
| 39 | Real user monitoring | verify-ship → [`references/post-rum.md`](../skills/verify/verify-ship/references/post-rum.md) | agent-scaffold (consent sign-off is human) | done (P5) |
| 40 | Auditing | verify-ship → [`references/post-auditing.md`](../skills/verify/verify-ship/references/post-auditing.md) | agent (audit events tested) | done (P5) |
| 41 | On-call | verify-ship → [`references/post-on-call.md`](../skills/verify/verify-ship/references/post-on-call.md) | human-infra (runbook drafted by the agent) | done (P5) |

Count: 19 + 6 + 5 + 11 = 41. Static analysis and lint are one technique of the chart with two reference files.
