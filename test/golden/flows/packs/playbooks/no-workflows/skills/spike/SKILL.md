---
name: spike
description: "Prove one unknown with throwaway code before the plan depends on it: one question, a scratch folder, the smallest thing that answers it, the result recorded. Typed only."
argument-hint: "<the one question to answer>"
disable-model-invocation: true
---
# Spike: turn "it should work" into "it worked, here is the output"

Question: $ARGUMENTS

**Use when** one thing the plan cannot afford to be wrong about is still a guess.
**Not when** the documentation answers it. Read first.

## Steps

1. **One question per spike,** written as yes or no, or as a number: "does the library stream on this platform?", "how long does one render take on this machine?"
2. **Work in a scratch folder** outside the product code. Nothing from a spike is imported by the product.
3. **Smallest thing that answers it.** No error handling, no structure, no tests.
4. **Record the result in the plan:** the question, what was run, the observed output and the decision it settles.
5. **Delete or park the spike.** If the code is worth keeping, rewrite it properly inside a plan part.

## Limits

Time-box each spike (default 30 minutes). At the limit, stop the spike, record what was learned and go on with the safer approach.

## Defaults

- The limit is reached without an answer: record "not proved", and plan for the case where it doesn't work.
- The answer changes the plan: change the plan, and say what changed.

## Done means

The plan's unknown is replaced by a recorded result, or by "this does not work, so the plan changes like this". Hand any lesson worth keeping to wrap-up.

## Failure modes

- A spike that quietly becomes the implementation.
- Proving a simpler cousin of the real question (the small file instead of the 2 GB one).
- Spiking something the documentation already answers.
