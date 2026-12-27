---
name: churn-save-flow
description: "Use when subscribers cancel or renewals fail. Plans the whole retention job: honest cancelling, capped save offers, early risk signals, card failure recovery and a way to measure real saves."
argument-hint: "[new|improve|payments] [churn data]"
---
# Churn save flow

Keep the subscribers who can honestly be kept: those who choose to leave, and those whose payment merely failed.

## When to use

- People cancel with no question asked and nothing offered.
- Save offers are given with no cost cap or proof that they keep anyone.
- Renewals fail on cards.
- You want to spot accounts at risk before they cancel.

## Not for

- Welcome, nurture or win-back email series.
- Setting prices or deciding what each plan holds.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | one sequence |
| scope | retention |
| roles | none |
| gate | plan, per-action |
| isolation | none |

Mode: a new flow runs all steps; payment recovery only runs steps 1, 2, 6 and 7; improving from data first compares reasons, offer acceptance and 90-day survival per offer, then changes only the weakest part.

1. Read what the project has recorded, then ask only what is missing: churn split into chosen and failed payment, subscribers, revenue per account, billing interval, whether pause and downgrade exist, past reasons, what the billing system already retries and emails. Look at failed payments first: often a large share, and the cheapest to win back.
2. Fix the ground rules. Cancel stays visible on every step and is no harder than signing up, no forced call or chat, cancelling still works if the offer step errors, and a confirmation is sent. Check the current cancellation, renewal notice and data rules where customers live and have them reviewed; this changes by region and date. If an app store bills the customer, it owns cancelling and retries; plan only what the store allows.
3. Design the cancel screens, survey reasons, matched offers, offer limits and customer variants with <<item:cancel-flow-patterns>>. That item owns them; take its result into the next step.
4. Put a cost cap beside every offer in that result: what one save may cost and the total per period. A reason with no offer is marked none.
5. Early warning, so there is still time to act: take accounts that already left, look at what changed in their records beforehand, and keep only the changes that stayers did not show too. Group accounts only as finely as you have different responses, and give each group a response and an owner. Check the grouping on a later period before trusting it.
6. Failed payments:
   - Prevent: find in the billing records why charges have failed here. For each cause that can be seen coming, act before the charge date, by asking the customer for new details in time or by using what the billing system offers to avoid the failure.
   - Sort declines: temporary (funds, processor error) retry; permanent (lost, stolen, closed, expired) ask for a new method, do not retry; authentication needed, send the person to confirm.
   - Retry with the billing system's own timing, else a few spaced attempts inside the processor's retry limits.
   - Remind when the payment fails and a few more times before access changes: plain, no blame, deadline, secure expiring payment link.
   - A stated grace period, then pause the account and keep the data. Stop reminders the moment payment lands.
7. Measure chosen and failed-payment churn apart, plus offer acceptance, pause returns and recovery rate. A save counts only if the account still pays 90 days later, or after the discount ends if later. Compare kept revenue with offer cost, against a holdout if you can. Change one thing at a time.
8. Ship in phases: basic flow and expiry notices; then pause, fallback and reminders; then risk scoring.

## Stops

- The plan gate: the reason-to-offer map and cost caps go to the user before anything is built.
- Any change to the live billing system, retry settings or customer messages waits for the user, one action at a time.
- A request to hide or block cancelling: refuse that part and say why.

## Done means

- Every reason has an offer or a stated none, each with a cap.
- The cancel path is reachable at every step.
- Temporary and permanent declines are handled differently.
- A save is defined with its waiting period.
- Offer any lesson about why people leave at wrap-up.

## Failure modes

- Counting an accepted offer as a save: many leave a month later.
- Saves bought at a discount that costs more than the revenue it keeps.
