---
name: media-spend-plan
description: "Use when paid image, video, voice or music generation or a rented GPU is about to run. Prices it, tests one item, tracks the total and closes out what the run started."
argument-hint: "[what you want to generate]"
---
# Media spend plan

Retakes and machines left running cost more than the first price suggests. Price it, try one, then run.

## When to use

- A batch of clips, images or voice lines is about to be generated through a paid service.
- A GPU endpoint or machine is about to be rented for rendering or inference.
- You need to know what a paid run has cost so far and what still bills.

## Not for

- Limits on agent or general paid work that is not media. Use <<item:spend-guard>>.
- Choosing which model to use.
- A monthly cloud budget alert.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | light |
| scope | doc |
| roles | none |
| gate | per-action |
| isolation | none |

1. List each step with its billing unit: per image, per second of output, per character or credit, per request, per GPU hour (including cold start and idle time), storage.
2. Fill the [price table](references/price-table.md) from the provider's own page today, with the link and date. Use an estimate call or dry run if there is one. A step with no price row is not run.
3. Show the total with an expected retake factor, the assumption it hangs on most, and the balance: "about X, balance Y, leaves Z". If it takes more than about a third of the balance, say so plainly. Offer a cheaper route: smaller model or size, shorter sample, free tier, local run.
4. Ask for a yes to one smoke test with the cheapest real input, end to end. It is paid too.
5. Then ask for a yes to the stated total. More items, a bigger machine or extra variants need a new yes. "Just finish it" releases the work, not the money.
6. Iterate on a draft model or low size, render final once. Keep the seed and settings of a good result.
7. After each call log: step, model, seed, units, cost, output path, running total, projected total.
8. Make the batch resumable: skip outputs that already exist, so a failure at item 40 of 50 does not repay 39. A timed-out async job may still finish and bill: check its status before resending.
9. If the paid engine fails, report and ask. Never switch to another one silently.
10. Close out: list every endpoint, machine, queued job, subscription and schedule, taken from the provider's console or list command, not only your own log. Stop only what this run created. List anything else with its state and ask what to do with it. Ask before any delete that loses data, whoever created the thing. Record each state and how it was stopped.

## Stops

- Running total would pass the approved figure: stop and ask.
- The price cannot be found: do not run that step.
- Two failures in a row with the same error: stop paying for more of it.

## Done means

- The actual total is reported next to the estimate.
- Every billable thing this run created is stopped, deliberately kept, or marked "cannot verify" with the one place to check; anything else found is listed for the user.
- A price or retake surprise was offered at wrap-up.

## Failure modes

- A stopped machine can still bill its disk or reserved capacity. Deleting ends that but may lose data: ask first, then say which was done.
- A cancelled job may already be charged.
- A serverless endpoint with a minimum of one worker bills while idle.
- A retake is a new charge, and video retakes dominate the bill.
