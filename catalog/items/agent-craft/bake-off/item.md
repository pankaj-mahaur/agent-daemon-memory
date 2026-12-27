---
name: bake-off
description: "Use for finding the better model, prompt, voice, provider or setting: run each on one real input, compare quality, speed, cost; you pick one to ship as the default, losers are cleaned up. Typed only."
argument-hint: "<what to compare, on which input>"
---

# Bake-off: variants on real data, you pick, the winner is locked

Comparison: $ARGUMENTS

## When to use

**Use when** only the produced output can show which choice is right, be it of a model, a voice, a prompt, render settings, a scraper or a chain of providers.

## Not for

**Not when** documentation can settle it. Look it up instead.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | one comparison on one real input: one smoke run, then every variant; no number of variants is set |
| scope | the comparison and input you name; the variants differ in exactly one thing |
| roles | none |
| gate | decision: you pick the winner; per-action: your approval before any spend that is not free, and your yes before losers are removed; nothing is committed, pushed or deployed |
| isolation | none |

Nothing is committed, pushed or deployed by this recipe.

### Phases

| # | Phase | Do | Gate to pass |
|---|---|---|---|
| 1 | Frame | What is compared, on which **real** input, judged by what. Hold everything else fixed | The variants differ in exactly one thing |
| 2 | Cost check | Multiply the number of runs by the price and time of one, and set that against what you have left. Offer a cheaper route if one exists | A run that costs money waits until **you approve the spend** |
| 3 | Smoke one | Take one variant the whole way through on a small input | The full sweep starts only on a working pipeline |
| 4 | Sweep | Run every variant, with predictable output names (`<variant>-<setting>.<ext>`) in a single folder, so a failure can be rerun by itself | Each variant has an output or a loud failure |
| 5 | Compare | A single table listing each variant, its settings, what was measured (score, size, cost, time) and where to listen or look, followed by your ranking and its reason | Judging needs no terminal |
| 6 | Pick | You choose | An explicit choice |
| 7 | Lock | Put the winner into the config and the defaults, noting the asset path and the precise settings | The next session picks up the winner unprompted |
| 8 | Clean | List the losers (files, installed packages, running machines) and remove them on your yes | Nothing left running or billing |
| 9 | Close | The table, the pick and the settings in one short note | Handed over |

## Rules

- Report a failing variant as failed, and never slip another engine into its place unannounced.
- A paid sweep waits for the single smoke run to pass.
- If the session started a machine that costs money, check before finishing that it is terminated or stopped, and name it.
- Do not pitch against a locked winner again. It is reopened only if the input changes or you ask for it.

## Stops

- Before any spend that is not free.
- Before removing a loser that is not clearly a trial copy.

## Done means

Every place that needs the winner has it as the default and the comparison table is on file. The losing variants are removed and no meter is still running. Hand any lesson worth keeping to wrap-up.

## Failure modes

- Comparing variants on a toy input and picking by feel.
- Changing two things between variants, so the result cannot be attributed.
- Leaving a paid machine running after the pick.
