---
name: verify-quality
description: "Use when lint/type errors, static analysis findings, an API/schema contract change, a performance or speed claim, a benchmark or formal invariants come up (state machine, protocol, permission rules) — any time a change must be proven clean, compatible or fast, not just passing tests. Picks the right check, runs the repo's own config first, compares against a baseline and reports evidence the user can trust."
when_to_use: "Before saying a diff is lint-clean or type-safe; when a shared API, schema, event or file format changes; when someone claims code got faster or scales; when a protocol, state machine or permission model changes; when CI fails on lint, types or a static analyzer."
disable-model-invocation: true
user-invocable: false
---

# Verify quality

Prove a change is clean, compatible and fast enough, with evidence. Tests are
covered by `verify-tests`; this skill covers the checks around them.

Read the shared rules first: [../verify-tests/references/_core.md](../verify-tests/references/_core.md)
(how to run, baseline, trust) and [../verify-tests/references/_evidence.md](../verify-tests/references/_evidence.md)
(what a report must contain).

## Engine first

If the verification engine is installed
(`<plugin>/server/verify.mjs` in the Claude Code plugin, where `<plugin>` is the folder this file's `skills/` is in: you read it as `<plugin>/skills/verify-quality/SKILL.md`; `dist/bin/verify.mjs` in the installed npm package), use it before doing anything by hand:

- `node <engine>/verify.mjs plan` — shows which techniques the diff needs and why.
- `node <engine>/verify.mjs run` — runs them and writes one summary.

Use this skill's references to judge and explain the result, or to run a
technique the engine skipped. If the engine is absent, follow the reference by
hand.

## Pick the reference

| The change or claim | Read |
|---|---|
| Any diff in a repo with a linter config, or a lint failure in CI | [references/lint.md](references/lint.md) |
| Type errors, a type checker, a static analyzer, "is this safe" on changed files | [references/static-analysis.md](references/static-analysis.md) |
| Protocol, state machine, lock, permission lattice, invariant that tests cannot cover | [references/formal-verification.md](references/formal-verification.md) |
| Shared API, OpenAPI/GraphQL/protobuf schema, event payload, file format | [references/contract.md](references/contract.md) |
| "This is faster", a hot-path change, an algorithm swap | [references/benchmark.md](references/benchmark.md) |
| Load, latency, throughput, memory or scaling behaviour of a service | [references/performance.md](references/performance.md) |

Several can apply. Run the cheap ones first: lint, then static analysis, then
contract, then benchmark or performance, then formal.

## Rules for every technique

- Use the repo's own config and scripts first (`package.json` scripts,
  `Makefile`, CI workflow). If the repo has none, report "not run: tool
  absent" and go on; add no tool, dependency or config on your own.
- Run `npx`/`uvx`/`docker` only for tools already pinned in the repo's
  lockfile or config, or images already present locally. Any download
  (first-time `npx`/`uvx` fetch, `docker pull`, browser install) is
  skipped and reported, unless the user already asked for it.
- Compare against a baseline from the base branch. A finding that existed
  before the change is not a new failure; a new one is.
- Never edit the config, raise a threshold or add an ignore to make a check
  pass. If a rule is wrong, say so in the report and go on.
- If a tool's flags are not marked VERIFIED in the reference, read its
  `--help` before running it.
- If a tool is absent, report "not run: tool absent" — never claim a pass.

## Report

One line per technique: what ran, the command, pass/fail, the number that
matters (new findings, p95, t value, states explored) and the baseline it was
compared with. Then the next step, if any.
