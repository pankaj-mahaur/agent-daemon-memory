---
name: assumption-test
description: "Use when a plan rests on guesses nobody has checked, such as that users will pay. Ranks them, then tries the riskiest with a cheap experiment and pass or fail lines fixed beforehand."
argument-hint: "[idea or plan]"
---
# Assumption test

Find the belief that would sink the idea if it were wrong, and check it before building.

## When to use

- A build is about to start on claims like "users want this" or "the service can handle it".
- Two people disagree and neither has evidence.

## Not for

- Questions that published sources already answer. Look them up.
- A change that is cheap to ship and easy to remove. Ship it and watch.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| scope | brief |
| roles | none |
| gate | decision |
| isolation | none |

1. State the idea in one sentence: who does what, and why it pays off.
2. List the assumptions as "We believe that ...". Cover four kinds: they want it, they can use it, it can be built, it is worth it to you.
3. Rate each twice, high or low: how much the idea depends on it, and how much observed evidence you have. Opinions, yours included, are not evidence.
4. Take high dependence with low evidence. Test at most 3, the most fatal first.
5. Pick the cheapest test that could prove the belief wrong:
   - can it be built: a throwaway spike with a time box, on the hardest part only;
   - can people use it: a clickable prototype and a task, watched without helping;
   - is the problem real: 5 interviews about the last time it happened, not about what they would do;
   - will they act: a fake door, a button or sign-up for a thing not yet built, which says so on the next screen and takes no money.
6. Before running it, write the card and get the user's agreement:

```text
Belief:
Test and sample:
Pass if:   (a count, such as 8 of 100 visitors sign up)
Fail if:
Unclear:   (anything between, and what happens then)
Deadline and cost cap:
```

7. Run it, or hand the user what they need to run it. Never invent responses or results.
8. Compare with the card as written. Record pass, fail or unclear, then the choice: go on, change the idea, or stop.

To save the cards, look for an existing discovery or decision file first and add to it.

## Stops

- The user will do the same thing whatever the result: drop that test.
- No pass and fail line can be agreed: do not run it.
- The deadline or cost cap is reached: stop and compare with the card. It is unclear only if the planned sample was not reached or the result lies between the lines.
- The fatal belief fails: stop testing the rest and bring the choice to the user.

## Done means

- Each tested belief has a card written before the result, a result and a next action.
- Untested high-risk beliefs are listed as open.
- Any lesson worth keeping was offered at wrap-up.

## Failure modes

- The pass line is lowered after a weak result. A changed line means a new test.
- Praise and "I would use that" are counted as demand. Count what people did or gave up: time, contact details, money.
- The easy assumption gets tested because the fatal one is awkward.
- Friends and colleagues are the sample.
