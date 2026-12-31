---
name: verify-change
description: "Use before saying done, fixed, passing or ready on a change that touched code: proves it works. Also use after changing code, and when asked which checks to run, to verify this change, test it or prove it works. Picks which checks fit the change, runs the verify engine's plan, reads it, then reads the technique skill (verify-tests, verify-quality, verify-security, verify-ui, verify-ship) and reference that carries each technique."
when_to_use: "Code changed this session and nothing has verified it since; about to claim done, fixed, passing or ready; the user asks which checks to run, what to test, verify this change, check it, prove it, is it safe to ship; unsure which technique fits."
---

# Verify change (router)

The entry point for verification, and the only model-invocable skill of the pack (so the skill list stays short). Plan first, then route each technique to the technique skill that carries it. The technique skills hold the how; this skill holds the order and the honesty rules.

Run it BEFORE the final "done". Running the project's own `npm test` is not the same as this: the engine's plan covers what the change touches, and its run is recorded against the tree.

## 1. Plan (runs nothing)

Run the engine's plan from the project folder, once:

```
node "${CLAUDE_PLUGIN_ROOT}/server/verify.mjs" plan
```

If that path starts with a `$`, you opened this file by its path and nothing filled the folder in: this file is `<plugin>/skills/verify-change/SKILL.md`, so put that `<plugin>` folder there.

(Without the plugin: `npx -y agent-daemon-memory verify plan`. The user can type the `verify-plan` command for the same output; where the memory MCP server is connected, the read-only `verify_plan` tool prints it too.)

Read the plan: the techniques that fit the diff, the ones skipped and why, the budget and the work mode. Under "Not checked by the engine" it lists the changed files no command of the engine looks at (a migration, an API document, a Dockerfile, UI, sign-in code, a dependency) with the skill to read, and changed code no test names. Follow those guides, or report each line as not checked: the engine passing says nothing about them. If the plan says "No applicable technique", say so: that is not a pass.

## 2. Respect the work mode

The plan names the session's work mode. It decides what may run:

| Mode | What verification does |
|---|---|
| `read-only` | Plan only. Never run repo scripts, tests or builds. Report the plan. |
| `auto` (default) | Cheap checks within the agent budget (60 s): `verify.mjs run`. Name what the full plan would add. |
| `nonstop` | The full plan without pausing: `verify.mjs run --budget full`. |
| others | As `auto`. |

No mode grants permission to deploy, publish, spend, or touch a shared environment.

## 3. Run and route

- Run the planned checks with the engine (`verify.mjs run` in your own shell, one call: it runs techniques in parallel child processes, time-boxed). The `verify_run` tool starts no repo code: when the plan has any, it answers `not-run` with the exact commands, and you run those in your shell. If your shell may not run one, report it as not run and go on.
- For each technique in the plan, open its reference below and follow it: what to check, the commands, the evidence to report.
- Tests changed in this diff? Run the trust gate: `verify.mjs trust` (or the `verify-trust` command). It flags weakened, skipped or deleted tests and mutation-tests changed lines when a mutation tool is already installed. Explain every trust flag in the report.
- The last summary: `verify.mjs report` (or `verify-report`).

Which technique skill (the model does not list these; open the file next to this skill's folder, `../<name>/SKILL.md`, then the reference it names):

- **verify-tests**: unit, functional, component, regression (red then green), smoke, coverage, mutation, property-based, fuzz.
- **verify-quality**: static analysis and lint, formal verification, benchmarks, contract, performance.
- **verify-security**: threat modeling, penetration testing.
- **verify-ui**: acceptance, UI/UX, usability.
- **verify-ship**: deploy (integration, tap compare, load, shadowing, config, soak), release (canary, monitoring, traffic shaping, feature flags, exception tracking) and post-release (teeing, profiling, logs and events, chaos, monitoring, A/B tests, tracing, dynamic exploration, RUM, auditing, on-call).

## 4. Analysis fan-out

When several techniques produced results, you may hand each technique's results and the diff to the `verifier` agent (read-only: Read, Grep, Glob), one per technique, in parallel, and merge their findings into one summary. It never runs anything and never edits. Where the `verifier` agent is not available, analyse the techniques one after another yourself.

## 5. Honesty rules (always)

- No completion claim without fresh evidence from this session: the command, its exit code, the pass/fail/skip counts. Old runs don't count after a new edit.
- Never fake a pass. A skipped, timed-out, not-set-up or "no tests" technique is not a pass: name it.
- A failing check: fix the code, not the test. Never loosen, skip or delete a test to go green.
- Shared environments (staging, a shared database, a cloud account, production): skip the check and report it as not run, unless the user's request already names that target. Never production.
- Downloads (installing a tool, a browser, a scanner, a mutation tool): skip and report, unless the user already asked for it; the engine never downloads.
- Nothing here is a reason to stop and ask: skip it, say it was not run, and go on.
- `human-infra` techniques: hand over the checklist from the reference; never claim them.

## Technique table (all 41)

Who runs it: **agent** runs locally with evidence; **agent-scaffold** writes and dry-runs, a person runs it for real; **human-infra** is a checklist for a person.

| # | Phase | Technique | Reference | Who |
|---|---|---|---|---|
| 1 | Pre-production | Unit | [verify-tests/unit](../verify-tests/references/unit.md) | agent |
| 2 | Pre-production | Functional | [verify-tests/functional](../verify-tests/references/functional.md) | agent |
| 3 | Pre-production | Component | [verify-tests/component](../verify-tests/references/component.md) | agent |
| 4 | Pre-production | Regression | [verify-tests/regression](../verify-tests/references/regression.md) | agent |
| 5 | Pre-production | Smoke | [verify-tests/smoke](../verify-tests/references/smoke.md) | agent |
| 6 | Pre-production | Coverage | [verify-tests/coverage](../verify-tests/references/coverage.md) | agent |
| 7 | Pre-production | Mutation | [verify-tests/mutation](../verify-tests/references/mutation.md) | agent |
| 8 | Pre-production | Property-based | [verify-tests/property-based](../verify-tests/references/property-based.md) | agent |
| 9 | Pre-production | Fuzz | [verify-tests/fuzz](../verify-tests/references/fuzz.md) | agent (time-boxed) |
| 10 | Pre-production | Static analysis (incl. lint) | [verify-quality/static-analysis](../verify-quality/references/static-analysis.md), [verify-quality/lint](../verify-quality/references/lint.md) | agent |
| 11 | Pre-production | Formal methods (light) | [verify-quality/formal-verification](../verify-quality/references/formal-verification.md) | agent (when the tool is installed) |
| 12 | Pre-production | Benchmark | [verify-quality/benchmark](../verify-quality/references/benchmark.md) | agent |
| 13 | Pre-production | Contract | [verify-quality/contract](../verify-quality/references/contract.md) | agent |
| 14 | Pre-production | Performance | [verify-quality/performance](../verify-quality/references/performance.md) | agent-scaffold (local or staging only) |
| 15 | Pre-production | Acceptance | [verify-ui/acceptance](../verify-ui/references/acceptance.md) | agent |
| 16 | Pre-production | UI/UX (visual regression, accessibility, keyboard) | [verify-ui/ui-ux](../verify-ui/references/ui-ux.md) | agent |
| 17 | Pre-production | Usability | [verify-ui/usability](../verify-ui/references/usability.md) | human-infra (checklist handed over) |
| 18 | Pre-production | Penetration | [verify-security/penetration](../verify-security/references/penetration.md) | agent-scaffold (local target, user OK) |
| 19 | Pre-production | Threat modeling | [verify-security/threat-modeling](../verify-security/references/threat-modeling.md) | agent-scaffold (draft for review) |
| 20 | Deploy | Integration | [verify-ship/deploy-integration](../verify-ship/references/deploy-integration.md) | agent (local containers) |
| 21 | Deploy | Tap compare | [verify-ship/deploy-tap-compare](../verify-ship/references/deploy-tap-compare.md) | agent-scaffold (offline replay; real traffic is human-infra) |
| 22 | Deploy | Load | [verify-ship/deploy-load](../verify-ship/references/deploy-load.md) | agent-scaffold (1-user smoke against local) |
| 23 | Deploy | Shadowing | [verify-ship/deploy-shadowing](../verify-ship/references/deploy-shadowing.md) | agent-scaffold (apply is human-infra) |
| 24 | Deploy | Config tests | [verify-ship/deploy-config](../verify-ship/references/deploy-config.md) | agent |
| 25 | Deploy | Soak | [verify-ship/deploy-soak](../verify-ship/references/deploy-soak.md) | human-infra (hours, staging) |
| 26 | Release | Canary | [verify-ship/release-canary](../verify-ship/references/release-canary.md) | agent-scaffold (a human promotes) |
| 27 | Release | Monitoring (release) | [verify-ship/release-monitoring](../verify-ship/references/release-monitoring.md) | agent-scaffold (alert rules checked locally) |
| 28 | Release | Traffic shaping | [verify-ship/release-traffic-shaping](../verify-ship/references/release-traffic-shaping.md) | agent-scaffold (production change is human-infra) |
| 29 | Release | Feature flags | [verify-ship/release-feature-flags](../verify-ship/references/release-feature-flags.md) | agent (both branches tested; default off) |
| 30 | Release | Exception tracking | [verify-ship/release-exception-tracking](../verify-ship/references/release-exception-tracking.md) | agent-scaffold |
| 31 | Post-release | Teeing | [verify-ship/post-teeing](../verify-ship/references/post-teeing.md) | agent-scaffold (a human enables) |
| 32 | Post-release | Profiling | [verify-ship/post-profiling](../verify-ship/references/post-profiling.md) | agent (local); production is human-infra |
| 33 | Post-release | Logs and events | [verify-ship/post-logs-events](../verify-ship/references/post-logs-events.md) | agent (redaction tested) |
| 34 | Post-release | Chaos | [verify-ship/post-chaos](../verify-ship/references/post-chaos.md) | agent-scaffold (staging only, user OK) |
| 35 | Post-release | Monitoring (post-release: SLOs, burn rate) | [verify-ship/post-monitoring](../verify-ship/references/post-monitoring.md) | agent-scaffold |
| 36 | Post-release | A/B testing | [verify-ship/post-ab-tests](../verify-ship/references/post-ab-tests.md) | human-infra (pre-registered metric, privacy review) |
| 37 | Post-release | Tracing | [verify-ship/post-tracing](../verify-ship/references/post-tracing.md) | agent-scaffold |
| 38 | Post-release | Dynamic exploration | [verify-ship/post-dynamic-exploration](../verify-ship/references/post-dynamic-exploration.md) | human-infra (saved read-only queries) |
| 39 | Post-release | Real user monitoring | [verify-ship/post-rum](../verify-ship/references/post-rum.md) | agent-scaffold (consent sign-off is human) |
| 40 | Post-release | Auditing | [verify-ship/post-auditing](../verify-ship/references/post-auditing.md) | agent (audit events tested) |
| 41 | Post-release | On-call | [verify-ship/post-on-call](../verify-ship/references/post-on-call.md) | human-infra (runbook drafted by the agent) |

The full status of each row is in the coverage table of the package's docs (docs/COVERAGE.md).
