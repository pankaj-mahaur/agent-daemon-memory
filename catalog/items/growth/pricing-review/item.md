---
name: pricing-review
description: "Use when setting or changing plans, the charging unit, a free tier or trial, or raising prices. Returns options with trade-offs, data gaps and a test plan, never a price presented as settled."
argument-hint: "[product] [what is changing]"
---
# Pricing review

Three separate questions: what each plan holds, what unit is charged, and how much. Answer each with its evidence.

## When to use

- Pricing is new or muddled.
- The charging unit, free tier or trial is open.
- Prices may go up.

## Not for

- Cancel flows and save offers.
- The layout of a pricing page.
- A margin sum on its own.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | one sequence |
| scope | pricing |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Read project notes, then ask what is missing: current plans and prices, segments, self-serve or sales-led, value buyers get, what they would use instead and its cost, conversion, revenue per account, churn, plan mix, discounting, cost to serve, and the goal (growth, revenue or profit).
2. Mark every input measured, reported or assumed.
3. Bound the price: value to the buyer is the ceiling, the next best alternative the reference, cost to serve the floor. Cost plus a markup is not the method.
4. Test each candidate unit (seat, usage, record, transaction, module, flat): does more mean more value; can the buyer predict the bill; does it grow with the customer; is it hard to game; can you meter it. Name the bill surprises it causes.
5. Package: usually three plans, each with a clear buyer. A fourth needs a named group that falls in a gap. Split by features, limits, support or admin and security needs. Free tier if free users cost little and spread the product; trial if value shows after setup (about 1 to 2 weeks simple, up to 4 complex); quote-based if deals need contracts or security review.
6. Research cheapest first:
   - buyer talks, lost-deal reasons, rivals' public prices with a check date;
   - four price questions (too cheap to trust, bargain, getting expensive, too expensive), roughly 100 or more answers per segment. Plot cumulative shares, too cheap and bargain as falling curves, getting expensive and too expensive as rising ones: too cheap meets getting expensive is the low edge, too expensive meets bargain the high edge;
   - yes or no purchase questions at varied prices;
   - best and worst choice over 8 to 15 features to place them in plans.
   Stated willingness overstates real buying: treat results as a range to test.
7. Give two or three options, one being no change: who pays more or less, revenue effect with its assumption, margin per plan, migration work, risk.
8. For an increase, choose: new customers only, existing ones later with months of notice, bundled with added value, or a restructure. Say what changes and when, offer an annual lock or grace period, expect some loss and set the level at which you stop. Check contract and notice rules.
9. Presentation stays truthful: no fake crossed-out price, decoy plan, hidden fee or forced annual term.
10. Test plan: change, who sees it (new customers first), revenue per visitor or account as primary, guardrails (churn, refunds, support load), duration, decision rule, rollback. Different prices to similar people at once risks trust and may break rules; consider cohorts, regions or plan design.

## Stops

- The plan gate: the goal and marked inputs go to the user before options are built.
- Changing live prices, billing or customer notices is the user's action.
- No data for a number: label it a test value.

## Done means

- Unit, packaging and level each have a finding.
- Options carry trade-offs and assumptions; data gaps are listed.
- A test with a rollback exists.
- Offer any lesson about what buyers pay for at wrap-up.

## Failure modes

- Conversion rises while revenue per account falls.
- One survey average across very different segments.
- A competitor's price copied without their costs or buyers.
- Existing customers and billing system limits remembered too late.
