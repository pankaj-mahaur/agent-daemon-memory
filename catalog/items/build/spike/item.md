---
name: spike
description: "Use for de-risking a plan: find out if something technically works before you promise or build it, with a quick disposable prototype in a scratch folder: one question, run it, record it. Typed only."
argument-hint: "<the one question to answer>"
---

# Spike: turn "it should work" into "it worked, here is the output"

Question: $ARGUMENTS

## When to use

**Use when** one thing the plan cannot afford to be wrong about is still a guess.

## Not for

**Not when** the documentation answers it. Read first.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | one question |
| scope | the question in the arguments, kept apart from the product code |
| roles | none |
| caps | time box of 30 minutes per spike unless set otherwise |
| gate | decision (at the time limit, carry on or try another approach), per-action |
| isolation | scratch folder, away from the product code |

1. **One question per spike,** written as yes or no, or as a number (whether the library streams on this platform, how long one render takes on this machine).
2. **Keep it in a scratch folder,** away from the product code. The product never imports anything a spike produced.
3. **Build only as much as gives the answer.** Leave out tests, structure and error handling.
4. **Write into the plan** what was asked, what you ran, what output you saw and which decision that settles.
5. **Delete or park the spike.** If the code is worth keeping, rewrite it properly inside a plan part.

## Limits

Each spike gets a time box, 30 minutes unless set otherwise. When it runs out, say what you found and ask whether to carry on or try another approach.

## Stops

- At the time limit.
- When the answer changes the plan.

## Done means

A written result now stands where the plan had an unknown, either what you saw or the finding that it does not work, with how the plan changes. Hand any lesson worth keeping to wrap-up.

## Failure modes

- A spike that quietly becomes the implementation.
- Proving a simpler cousin of the real question (the small file instead of the 2 GB one).
- Spiking something the documentation already answers.
