---
name: cro-audit
description: "Use when a landing, pricing, checkout or signup page, paywall or popup gets traffic but people do not buy or sign up, or drop off. Read-only review of why, ranked by impact."
argument-hint: "[page or flow] [conversion goal]"
---
# Conversion audit

One surface, findings you can point at, ranked by impact against effort.

## When to use

- A named page or flow converts badly or annoys people.

## Not for

- Designing the experiment: <<item:experiment-plan>>.
- Locating the leaking funnel step, or writing new copy.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | one surface |
| scope | page, form, signup, onboarding, paywall or popup |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Read the positioning card if present. Fix the surface and ask: conversion goal, business type, who arrives and from where, current rate and data, what was tried, legal or data limits, what happens next.
2. Look at the real thing, rendered or in screenshots, on desktop and at about 390px wide. Walk it as a new visitor, including wrong input and dismissal. Use a test or staging copy and test data; on a live page stop before the final submit or payment unless the user agrees to that action.
3. Apply the list for the surface.

| File | Read when: |
|---|---|
| references/surfaces.md | always: open the section for the surface |

4. Always add two passes. Accessibility: labels, announced errors, focus order, contrast, targets about 44px. Pressure tactics: fake urgency or scarcity, shaming or hidden decline, pre-ticked options, hidden costs, hard cancel, forced account.
5. Write each finding as: what was seen (element or screenshot), issue, why it costs conversions, fix, effort, expected impact (high, medium, low; say it is a judgement), severity.
6. Report quick wins, larger changes, test ideas as hypotheses, optional copy alternatives (two or three, marked drafts) and what was not checked. Offer a second critical read.

## Stops

- No page or screenshots: ask; do not audit from imagination.
- Edits, publishing and tracking changes are your action.
- A live submit or payment can create accounts, send leads or mail, or charge a card: stop before it unless the user agrees.
- Removing rate limits, verification or abuse protection to cut friction: do not propose it; send it to a security review.

## Done means

- Every finding names an observed element.
- Quick fixes and test ideas are separate, ordered by impact.
- Both extra passes are reported, and the gaps are listed.
- A lesson worth keeping was offered at wrap-up.

## Failure modes

- Generic advice such as "add social proof" with nothing observed. "Best practice" is not evidence.
- Quoting a benchmark rate with no source and date.
- Naming a drop-off point without data.
- Recommending pressure or removing the way out.
