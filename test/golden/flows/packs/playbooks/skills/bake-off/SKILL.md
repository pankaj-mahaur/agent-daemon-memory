---
name: bake-off
description: "Run several variants on real data, compare them side by side, pick the best by the stated measure, lock it as the default and list the losers. Typed only."
argument-hint: "<what to compare, on which input>"
disable-model-invocation: true
---
# Bake-off: variants on real data, one winner, locked

Comparison: $ARGUMENTS

**Use when** the right choice can only be seen in the output: a voice, a model, a prompt, a scraper, render settings, a provider chain.
**Not when** documentation can settle it. Look it up instead.
Nothing is committed, pushed or deployed by this recipe.

## Phases

| # | Phase | Do | Gate to pass |
|---|---|---|---|
| 1 | Frame | What is compared, on which **real** input, judged by what. Hold everything else fixed | The variants differ in exactly one thing |
| 2 | Cost check | Price and time per run, times the number of runs, against what you have left. Name a cheaper option when there is one | Free, or within a budget your request names; other variants are left out and listed |
| 3 | Smoke one | Run a single variant end to end on a small input | The pipeline works before the full sweep |
| 4 | Sweep | Run all variants. Name outputs predictably (`<variant>-<setting>.<ext>`) in one folder. A failed run can be repeated alone | Every variant produced an output, or failed loudly |
| 5 | Compare | One table: variant, settings, measured numbers (time, cost, size, score) and where to look or listen. Add your own ranking with the reason | You can judge without opening a terminal |
| 6 | Pick | Take the top of the ranking. When only taste separates two, take the cheaper one and say it was close | One pick, with its reason |
| 7 | Lock | Write the winner into the defaults and the config, with the exact settings and the asset path. Note the old value, so it is one edit to go back | A new session would use the winner without being told |
| 8 | Clean | Stop every machine this run started, once its output is saved. Move the losers' files to one folder and list them with the packages that were installed | Nothing left running or billing |
| 9 | Close | The table, the pick and the settings in one short note | Handed over |

## Rules

- A variant that fails is reported as failed. Never fill its slot with a different engine quietly.
- No paid sweep before the single smoke run has passed.
- At the end of any session that started a paid machine, confirm it is stopped or terminated and say which.
- A locked winner is not re-pitched. Reopen it only when you say so or the input changes.

## Defaults

- A variant costs money and your request names no budget: leave it out, with its estimated cost in the table.
- A loser that is not clearly a trial copy: leave it where it is and list it.

## Done means

The winner is the default everywhere it needs to be, the comparison table is saved, the losers are listed, and nothing is still costing money. Hand any lesson worth keeping to wrap-up.

## Failure modes

- Comparing variants on a toy input and picking by feel.
- Changing two things between variants, so the result cannot be attributed.
- Leaving a paid machine running after the pick.
