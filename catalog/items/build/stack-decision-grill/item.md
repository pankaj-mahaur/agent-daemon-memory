---
name: stack-decision-grill
description: "Use when choosing a tech stack, framework, database or architecture, or a build-or-buy or service split. Asks seven questions, one at a time, each with a kill rule, before recommending."
---
# Stack decision grill

Ask seven questions before recommending anything. This ends in a recommendation or a named gap. It never scaffolds or starts work.

## Rules of the session

- Say first that seven questions come before any recommendation.
- One question per turn, in order. Never bundle two.
- With each, offer your recommended answer and the reason.
- State the kill rule. If an answer trips it, stop and work on that gap before the next question.
- "I don't know" is the next thing to investigate, not a blank to fill with a guess.
- Write answers to a working file so the talk can resume. Look for an existing one first.
- A plan stays a proposal until the person agrees to it in their own words.

## The seven questions

Where a rule below turns on how big or how much, the line is a judgment call. Say which number you used and why.

### 1. How many engineers now, and how many in 12 months?

- Good: two integers, plus what pays for the hires. No ranges, no "growing".
- Why first: who is there to run the system limits the design more than anything else.
- Kill: many services from day one for a team too small to own and run each of them, now or in the coming year. Re-plan as one modular application.

### 2. How often must you release, and what slows releases today?

- Good: per change, daily, weekly or quarterly, plus one named bottleneck.
- Why: it sizes the pipeline, environments, feature flags and monitoring.
- Kill: quarterly releases with a fleet of services, or weekly releases with no feature flag plan. Fix the bottleneck first.

### 3. Who is it for? Pick exactly one.

- Product for customers, tool for staff, or promotional site.
- Why: each has a different cost shape. A marketing site needs no app stack. A staff tool built like a public product wastes effort. A product built like a staff tool looks broken.
- Kill: "a marketing site that becomes the product later". Build a static site and keep the product in its own codebase. Joining them later is cheap; pulling them apart is not.

### 4. What is one-year traffic at median and peak?

- Good: p50 and p99 requests per second, or daily active users: today's baseline times a growth factor with a named source.
- No traffic yet: estimate from a named source (signed customers, a waiting list, the launch audience) and size for that with stated headroom.
- Kill: a figure with no named source. Where a baseline exists, also kill a peak far above it with no evidence. Plan modest headroom and measure the real curve.

### 5. Will you hire for this stack, or train the current team into it?

- Good: open roles with a hiring route, or a named senior who has shipped with it. "Both" often means neither is planned.
- Kill: nobody experienced, no open roles and no hiring route. Choose what this team already runs in production.

### 6. What is the monthly ceiling for hosting and paid services in year one?

- Good: one figure and the person who approves it.
- Why: default managed services and add-ons can reach thousands a month before the first customer pays.
- Kill: no ceiling while defaulting to many paid add-ons. Set one, or accept the spend in writing.

### 7. What does done look like?

Get three measurable criteria with targets a machine can check. Cover:

- API latency at p50, p95 and p99. Example: p95 under 200 ms.
- Web experience on a mid-range phone on a mobile network. "Good" at the 75th percentile is LCP within 2.5 s, INP at most 200 ms, CLS at most 0.1 (checked 2026-12-24; verify on web.dev, the set changes). A mobile app or a service without pages names its own equivalent.
- Availability. Example: 99.9% over a rolling 30 days.
- Kill: an answer with no number. "Fast", "scalable" and "robust" are not criteria.

## Four facts you cannot skip

Team size (now and in 12 months), release cadence, audience type, monthly budget. If any one is unknown, give no recommendation. Keep asking.

## After question seven

1. Recommend the closest fit.
2. Show at least two near options and what each trades away.
3. Restate the three numbers from question 7. Without them the recommendation is incomplete.

If the choice is build or buy, do this for each part in question:

- Compare the yearly price with the engineer time to build it and to run it.
- Name who maintains it after launch.
- Say how you would leave: data export and the work to replace it. No way out is a cost to accept in writing.

Small case: one person with no budget has already ruled out a fleet of services, on questions 1 and 6.

## Traps

- Accepting a range or an adjective as an answer.
- Naming a stack first and asking afterwards. The questions then only defend the pick.
- Noting a tripped kill rule and carrying on.
- Sizing for traffic nobody can justify.
