---
name: variants-round
description: "Use when several very different approaches need building and judging side by side: one builder per concept, a panel scores them on a fixed rubric, you pick, the winner is locked. Typed only."
argument-hint: "<what to compare, on which input>"
---
# Variants round

Brief: $ARGUMENTS

Builders make the variants, judges who built none of them score, you decide. This is a written recipe run in the main thread.

## When to use

- Approaches differ in idea (prompts, models, voices, render settings, provider chains, script styles) and only real output shows which is right.
- Each variant takes real work to build, so it is worth a builder of its own.

## Not for

- One design or one build.
- Visual directions for a screen: use design-options.
- A question documentation can answer: look it up.
- Variants that differ in one setting and need no builders: a plain bake-off is cheaper.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | panel |
| size | 2 to 4 variants, one round |
| scope | brief |
| roles | none |
| stop | check: every variant has scores or a recorded failure; caps; stagnation: a rerun fails the same way |
| caps | rounds 1, perRun 18, wave 3 |
| cost-line | 4 + 3 agent calls |
| gate | plan before fan-out; per-action before spend, lock and removal |
| isolation | one worktree per code builder; a folder per builder for text or media |

1. **Frame.** What is compared, on which real input, judged by what. Hold everything else fixed. Read existing code and earlier locked choices; do not rerun a locked winner unless you ask or its input changed.
2. **Rubric first.** A few weighted criteria, what each score means, and hard fails (for example an unverifiable claim or a broken phone layout). Changing it after seeing results voids the round.
3. **Concepts:** 2 to 4, one line each, different in idea and not only in a colour or number.
4. **Cost.** If anything is paid, show price and time per run times runs, what you have left and a cheaper option. Wait for your approval of the spend.
5. **Smoke one** variant end to end on a small input. Then show the concepts, rubric, fixed inputs, number of builders and judges, and the cost, and wait for your go before fanning out.
6. **Fan out** one builder per concept, launched together, at most 3 at once, with the same brief: fixed inputs, rubric, owned paths, output name `<variant>-<setting>.<ext>`, report format. Pass any new instruction from you to the builders still running. Without parallel agents, build one at a time.
7. **Wait for real reports.** Never predict one. A failed variant is shown as failed and can be rerun alone; never fill its slot with another engine or method.
8. **Check outputs yourself:** run, open, screenshot. Compare results, not code.
9. **Panel:** launch three judges separately. Give each the rubric, the fixed input and all outputs under neutral labels; none sees another's scores before scoring. Each scores every variant with a reason per score. Keep disagreements visible; a hard fail is never averaged away.
10. **Compare:** one table with variant, settings, measured time, cost, size and scores, where to look or listen, then your ranking and reason.
11. **Decide.** Stop. You pick. A mix is a new variant. End as converged when a pick exists, or capped at the limit with what is unresolved.
12. **Lock.** List the exact files and settings the lock would change and wait for your yes. Then put the winner in the defaults and config, and record exact settings and asset path in project memory so a new session uses it unprompted. A code winner stays on its branch until you separately approve the merge.
13. **Clean.** List losers (worktrees, branches, files, installed packages, running paid machines), remove on your yes and state whether paid machines are stopped.

## Stops

- Before paid runs.
- After the smoke run, before fan-out: your go on the plan.
- After the comparison: the pick is yours and is not permission to merge or ship.
- Before the lock changes any file or setting.
- Before removing anything.
- The smoke run fails: fix it before fan-out.

## Done means

- The winner is locked wherever it has to be the default, or is waiting for your merge approval with its branch named.
- The comparison and rubric are saved.
- Losers are gone or listed, and nothing still costs money.
- Lessons go to wrap-up.

## Failure modes

- Variants differing in several uncontrolled ways, so the result explains nothing.
- Builders in one folder overwriting each other.
- Claiming parity with a reference from reading code.
