---
name: spend-guard
description: "Before and after anything billed per run or per hour (rented machines, paid APIs, rendering, cloud instances, agent budgets): estimate, stay inside the budget you named, start small, stop the meter. Typed only."
argument-hint: "[the paid run or resource]"
disable-model-invocation: true
---
# Spend guard: know the cost before, stop the meter after

Paid thing: $ARGUMENTS

A machine left running overnight, or a batch on the wrong tier, can cost more than the work was worth. Money is spent only inside a budget your request names, in every work mode: a non-stop mode releases the work, not the wallet.

**Use when**

- You are about to start a paid run, or scale one up (bigger batch, bigger machine, more variants).
- You ask what something will cost, or notice the balance draining.
- A session ends after it started a paid resource.

## Steps

1. **Estimate before running.** Rate times expected duration, or price per unit times units, from the provider's own pricing page, not from memory. State the one assumption the estimate depends on most.
2. **Compare with the balance.** "This run is about X. Balance Y. Leaves Z." If it is more than about a third of what is left, say so plainly.
3. **Take the cheaper path** when one does the job: a smaller machine or tier, a shorter sample, a free tier for the trial, a local run.
4. **Check it against the budget.** Your request names a paid run or an amount: go on while the total stays inside it. It names neither, or the total would pass it: don't start that run, list it as not done with its estimate and command, and go on with everything free.
5. **Smoke test small first.** One item end to end before the batch. A batch that fails at item 1 after a ten-minute cold start is money for nothing.
6. **Make long runs resume-safe,** so a failure at item 40 of 50 does not re-pay for the first 39.
7. **Report cost while it runs:** spent so far, items done, projected total.
8. **Stop the meter.** Know, for the provider in use, the difference between *stopped* (may still bill for storage or a reserved instance) and *terminated or deleted* (billing ends, data may be gone). Say which one you did and what was lost or kept.
9. **End-of-session check.** List everything started that can bill (machines, endpoints, instances, queued jobs, scheduled agents) with its state. If you cannot verify a state, say so and name the one place to check.

## Examples

- **One test render.** "Rate is 0.44 per hour; a clip takes about 6 minutes plus about 4 of cold start, so roughly 0.07 per clip. Balance is 7.15, so about 100 clips. The budget you named is 2.00: running one, then up to 25."
- **The session ends with a machine up.** "Still running: 1 machine, billed hourly. Stop keeps the volume and keeps billing storage; terminate ends billing and wipes the volume. The result is saved to object storage, so terminating loses nothing: terminated, billing ended."

## Defaults

- A spend no budget covers: not started, listed with its estimate.
- A machine this run started holds data that isn't saved: save it first, then terminate. If it can't be saved, stop the machine instead, and say what still bills.
- A machine this run did not start: leave it, and list it with its cost.

## Done means

The spend stayed inside the budget you named, the run was smoke-tested small, and at the end nothing is left billing, with each state reported. Hand any lesson worth keeping to wrap-up.

## Failure modes

- Starting a paid run because the mode said "go ahead, finish it".
- Quoting a price from memory. Prices and tiers change.
- Silently switching to a cheaper engine when the paid one fails. Report the failure and what it leaves undone.
- Ending the session without the billing check.
- Treating "stopped" as "free".
