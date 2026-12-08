# Verification coverage

Every technique of the testing chart (pre-production → deploy → release → post-release), the skill and reference file that carries it, who can run it, and its status. The user guide is [verification.md](verification.md).

Who runs it:

- **agent**: the agent (or the verify engine) runs it locally and reports evidence.
- **agent-scaffold**: the agent writes the script, config or manifest and validates it locally or as a dry run; running it for real needs a human or shared infrastructure.
- **human-infra**: a person or a shared environment does it; the agent hands over a checklist and never claims a pass.

Status: **P1 done** ships now. **P4** (pre-production references) and **P5** (production references) are planned parts. Production-side techniques never deploy, shift traffic, or run load or chaos against production; the agent writes and dry-runs, a human applies.

## Pre-production (20)

| # | Technique | Skill → reference | Who runs it | Status |
|---|---|---|---|---|
| 1 | Unit | verify-tests → `references/unit.md` | agent | P1 done |
| 2 | Functional | verify-tests → `references/functional.md` | agent | P1 done |
| 3 | Component | verify-tests → `references/component.md` | agent | P1 done |
| 4 | Regression | verify-tests → `references/regression.md` | agent | P1 done |
| 5 | Smoke | verify-tests → `references/smoke.md` | agent | P1 done |
| 6 | Coverage | verify-tests → `references/coverage.md` | agent | P1 done |
| 7 | Mutation | verify-tests → `references/mutation.md` | agent | P1 done |
| 8 | Property-based | verify-tests → `references/property-based.md` | agent | P1 done |
| 9 | Fuzz | verify-tests → `references/fuzz.md` | agent (time-boxed) | P1 done |
| 10 | Static analysis | verify-quality → `references/static-analysis.md` | agent | planned P4 |
| 11 | Lint | verify-quality → `references/lint.md` | agent | planned P4 |
| 12 | Formal methods (light) | verify-quality → `references/formal.md` | agent (when the tool is installed) | planned P4 |
| 13 | Benchmark | verify-quality → `references/benchmark.md` | agent | planned P4 |
| 14 | Contract | verify-quality → `references/contract.md` | agent | planned P4 |
| 15 | Performance | verify-quality → `references/performance.md` | agent-scaffold (local or staging only) | planned P4 |
| 16 | Acceptance | verify-ui → `references/acceptance.md` | agent | planned P4 |
| 17 | UI/UX (visual regression, accessibility, keyboard) | verify-ui → `references/ui-ux.md` | agent | planned P4 |
| 18 | Usability | verify-ui → `references/usability.md` | human-infra (checklist handed over) | planned P4 |
| 19 | Penetration | verify-security → `references/penetration.md` | agent-scaffold (local target, user OK) | planned P4 |
| 20 | Threat modeling | verify-security → `references/threat-modeling.md` | agent-scaffold (draft for review) | planned P4 |

Flaky tests are not a technique of their own: every reference says to quarantine and report them, never retry to green.

## Deploy (6)

| # | Technique | Skill → reference | Who runs it | Status |
|---|---|---|---|---|
| 21 | Integration | verify-ship → `references/integration.md` | agent (local containers) | planned P5 |
| 22 | Tap compare | verify-ship → `references/tap-compare.md` | agent-scaffold (offline replay; real traffic is human-infra) | planned P5 |
| 23 | Load | verify-ship → `references/load.md` | agent-scaffold (1-user smoke against local) | planned P5 |
| 24 | Shadowing | verify-ship → `references/shadowing.md` | agent-scaffold (apply is human-infra) | planned P5 |
| 25 | Config tests | verify-ship → `references/config-tests.md` | agent | planned P5 |
| 26 | Soak | verify-ship → `references/soak.md` | human-infra (hours, staging) | planned P5 |

## Release (5)

| # | Technique | Skill → reference | Who runs it | Status |
|---|---|---|---|---|
| 27 | Canary | verify-ship → `references/canary.md` | agent-scaffold (a human promotes) | planned P5 |
| 28 | Monitoring (release) | verify-ship → `references/monitoring-release.md` | agent-scaffold (alert rules checked locally) | planned P5 |
| 29 | Traffic shaping | verify-ship → `references/traffic-shaping.md` | agent-scaffold (production change is human-infra) | planned P5 |
| 30 | Feature flags | verify-ship → `references/feature-flags.md` | agent (both branches tested; default off) | planned P5 |
| 31 | Exception tracking | verify-ship → `references/exception-tracking.md` | agent-scaffold | planned P5 |

## Post-release (11)

| # | Technique | Skill → reference | Who runs it | Status |
|---|---|---|---|---|
| 32 | Teeing | verify-ship → `references/teeing.md` | agent-scaffold (a human enables) | planned P5 |
| 33 | Profiling | verify-ship → `references/profiling.md` | agent (local); production is human-infra | planned P5 |
| 34 | Logs and events | verify-ship → `references/logs-events.md` | agent (redaction tested) | planned P5 |
| 35 | Chaos | verify-ship → `references/chaos.md` | agent-scaffold (staging only, user OK) | planned P5 |
| 36 | Monitoring (post-release: SLOs, burn rate) | verify-ship → `references/monitoring-slo.md` | agent-scaffold | planned P5 |
| 37 | A/B testing | verify-ship → `references/ab-testing.md` | human-infra (pre-registered metric, privacy review) | planned P5 |
| 38 | Tracing | verify-ship → `references/tracing.md` | agent-scaffold | planned P5 |
| 39 | Dynamic exploration | verify-ship → `references/dynamic-exploration.md` | human-infra (saved read-only queries) | planned P5 |
| 40 | Real user monitoring | verify-ship → `references/rum.md` | agent-scaffold (consent sign-off is human) | planned P5 |
| 41 | Auditing | verify-ship → `references/auditing.md` | agent (audit events tested) | planned P5 |
| 42 | On-call | verify-ship → `references/on-call.md` | human-infra (runbook drafted by the agent) | planned P5 |

Note: the chart as summarised in the research lists 42 rows (20 + 6 + 5 + 11), one more than the plan's count of 41; feature flags appear under release here and under post-release in the original chart. The plan owner settles which row merges.
