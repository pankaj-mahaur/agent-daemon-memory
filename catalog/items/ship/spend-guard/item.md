---
name: spend-guard
description: "Use when something costs money: cost or price estimates, paid API calls, GPU or server rentals, renders, budget limits, or stopping charges. Quotes the price against the balance, waits for approval, holds a spending cap and checks that billing ended."
argument-hint: "[job or provider]"
---
# Spend guard

"Finish it" releases the task, never the wallet. Money gets its own question.

## When to use

- You are about to launch something that charges, or to scale it up.
- A price question, a shrinking balance, or doubt about a charge that may still be ticking.
- Closing a session in which something billable was started.

## Not for

- Designing what a product will spend on model calls once live.
- Keeping a per-task cost ledger.
- A general safety list for unattended runs.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | full |
| scope | one paid job or provider |
| roles | none |
| gate | per-action for each new spend and each deletion |
| isolation | none |

1. Price it from the vendor's rate card as it reads today. Count warm-up time, disk and egress along with the compute. State the one guess that would move the total most.
2. Put it in one line: "about X for this, Y available, Z after". Above roughly one third of Y, say so in words. Keep about 10 percent slack.
3. Name a cheaper route when there is one (smaller tier, shorter sample, free allowance, your own machine). The user chooses it, not you.
4. Wait for a yes that names this spend. A bigger batch or a dearer tier is a new question.
5. A stated ceiling goes into a file that the paying script reads before every call.

| File | Read when: |
|---|---|
| references/budget-cap.md | a cap is set, or a script makes the paid calls |

6. Before the first launch on a serverless endpoint, note its settings, then set minimum workers to zero and a job timeout. Change an endpoint this run did not create only with the user's agreement.
7. Push a single item through the whole pipeline first. A bad setting found on item one is cheap.
8. Record every request with its job id as you go, so that a crash near the end costs only the unfinished part.
9. One retry per failed job, then hand it back to the user. Paying again needs a defect you can point to, not a hope for a nicer result.
10. During long runs, post money used, count finished and the expected final bill.
11. Shut down on purpose. In the vendor docs, check what a paused or stopped resource keeps charging for, and what deleting it wipes. Copy results off first. Change and stop only what this run created or what the user agreed to. For a serverless endpoint that already existed, restore its earlier settings. One that this run created may have its maximum workers set to zero. Delete nothing without a yes. Then read the current spend rate.
12. Close with a full list: instances, endpoints, disks, pending jobs, timers that launch agents. Query each one now. For a timer, multiply one run's price by its frequency and offer to delete it.

```text
Before: 1 test clip, about <amount> (<unit price> x 1). Balance <amount>. Run it?
After:  machine <id> is stopped: its disk still costs <amount> a day. Delete it (files go) or keep it?
```

## Stops

- Nothing billable starts until the user says yes, and that holds for unattended runs as well.
- An agreed ceiling file that is missing, garbled or unreadable halts the run; it never means "unlimited".
- The job is bigger than the ceiling: list what would be left out and let the user decide.
- The chosen service errors out: say so. Switching to another one is the user's decision.
- Keys and tokens never appear in your output while you inspect accounts.

## Done means

- Every charge was quoted against the balance and approved before it began.
- The closing list gives a freshly checked state per resource, or says where the user has to look.
- Price surprises and provider quirks were handed to wrap-up.

## Failure modes

- A casual "sure, carry on" is read as a budget.
- A paused machine is assumed free while its disk drains the account for weeks.
- A second launch of the script buys the same outputs twice.
- The quote forgets warm-up and disk.

## Project add-on

Empty by default. A project can record its vendors, balance page, ceiling file path and warning share.
