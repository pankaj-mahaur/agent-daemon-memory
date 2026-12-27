---
name: tactic-picker
description: "Use when you are stuck on how to get users or leads and want marketing ideas. Picks five tactics that fit your business, stage, budget and hours, each with a first step and a measure."
argument-hint: "[product] [goal] [budget] [hours per week]"
---
# Tactic picker

Answer "what marketing should we try?" with a short, fitted choice instead of a long list.

## When to use

- Growth or leads are stuck and you do not know what to try next.
- You want marketing ideas that fit a small budget or few hours.

## Not for

- Designing one chosen channel in detail, such as a paid campaign (use <<item:ad-campaign>>), a referral programme, a content plan, a launch or directory listings.
- Positioning work or writing the copy.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | small |
| scope | one product, one goal |
| roles | none |
| gate | decision on which tactic to start |
| isolation | none |

1. Read the product or marketing notes the project has. Ask only for what is missing: what is sold and to whom; business type (self-serve, sales-led, marketplace, local, developer tool); stage (before launch, early, growing, scaling); goal (awareness, leads, activation, retention); money per month; people and hours per week; what was tried and how it went.
2. Read references/tactics.md and drop every row that does not match type, stage and budget. The table has no hours column: for each row left, estimate the hours per week of its first step and upkeep, say it is your estimate, and drop those over the user's limit.

   The table is a short selection with a first step and a measure for each row. For a longer list by category, see <<item:tactics-by-category>>; its tags are coded differently.

| File | Read when: |
|---|---|
| references/tactics.md | filtering and ranking tactics |

3. Rank the rest by fit with the goal and with what the team is good at. Leave out what already failed unless something material has changed, and name that change.
4. Use these leanings to break ties:
   - Before launch: waiting list with referrals, early access, preparing the launch.
   - Early: founder outreach, communities, pages that answer real questions.
   - Growing: paid acquisition, partners, events. Scaling: brand, new markets, local pricing.
   - Leads soon: search ads, targeted outreach, a lead magnet. These cost money or manual hours.
   - Authority: research, guest slots and talks. Slow.
5. Pick five from different families. At least one can show a result within weeks, and at most one is a large bet. If fewer than five fit, give fewer and say why.
6. For each, write:

```text
Tactic:
Why it fits you:
First steps (2 or 3, the first doable this week):
Measure, target and decision date:
Stop if:
Money, hours per week, skill needed:
```

7. Recommend which one to start with and why. The user chooses. Send detailed design to the matching method.

## Stops

- No answer on who buys or on the goal: ask, since every filter depends on it.
- A tactic carries legal or reputation risk (stunts, unsolicited bulk messages, scraped contacts): say so or drop it.
- The budget and hours fit nothing: report that and name what would need to change.

## Done means

- Five tactics, or fewer with the reason, each with all six fields filled.
- Every tactic fits the stated money and hours, added together for those run at once.
- One is recommended to start.
- A lesson such as a tactic the user ruled out and why is offered at wrap-up.

## Failure modes

- Benchmark numbers from elsewhere get presented as targets. Set targets from the user's own baseline, or make the first round measure one.
- Hours are underestimated and all five are started at once, so none is finished. Start one.
- The table is treated as evidence. Its fit tags are judgement, not measured results.
