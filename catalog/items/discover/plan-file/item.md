---
name: plan-file
description: "Use when a big feature, rewrite or migration takes weeks and needs the whole plan written down in one file: decisions, phases, milestones, progress, risks and how each part is checked."
---
# Long plan file for big builds

For work that runs over several sessions or ships in parts. It installs as a new file at `docs/templates/plan-file.md` and never replaces an existing one. Once approved, file the filled copy in the project's plan folder: a plan left in an assistant's private folder gets lost. Keep every heading; an empty one says why. Writing the plan is not the time to build it.

## Fill in

- {title}, {version}, {date}: plan name, draft number, date
- {test command}: what runs the tests here
- {branch}: working branch and what it starts from ({default branch} unless stated)
- {commit rule}: when commits happen and who may push or merge
- {progress}: parts done of total, current, next, what waits on the user
- {summary}: three plain lines
- {asks}: what the user asked or chose, each dated
- {measured}: what is true today, each with the file or command that showed it, including the test and build baseline
- {limits}: things never to touch, and what is out of scope
- {measures}: one row each: the measure, its target number or state, and the command or screen that shows it
- {decisions}: one row each: id, decision, why, citing code read, research or a spike; alternatives if close
- {questions}: options, your pick with one reason, whether it blocks the first part, the default if unanswered, the dated answer
- {ask map}: each feedback item, its part, and built, needs a decision, or no change with reason
- {parts}: one row each: id, scope, done-when as an observable check, reviewer, needs, size S, M or L, owned files, model tier
- {order}: sequence, what runs in parallel, file-by-file changes, helpers to reuse
- {checkpoints}: after which part the user looks, what they see and decide
- {spikes}: a yes-or-no or numeric question, pass condition written before the run, result
- {risks}: each with its guard
- {rollout}: only for batches: batch, parts, data changes, live check
- {later}: ideas not in this plan
- {verification}: see below
- {revisions}: version, date, review findings by severity, what changed

## Skeleton

```markdown
# {title} (draft {version}, {date})
Branch: {branch} | Commits: {commit rule} | Progress: {progress}
{summary}
## Context
Asked: {asks}
Today: {measured}
Do not touch / out of scope: {limits}
## Success measures
| Measure | Target | Shown by |
|---|---|---|
{measures}
## Decisions
| Id | Decision | Why |
|---|---|---|
{decisions}
## Questions for you
{questions}
## Asks to parts
{ask map}
```

```markdown
## Parts
Every part: brief, build, {test command}, review until nothing medium or higher, commit per the rule, update this file.

| Id | Scope | Done when | Review | Needs | Size | Owned files | Tier |
|---|---|---|---|---|---|---|---|
{parts}

{order}
## Checkpoints
{checkpoints}
## Spikes
{spikes}
## Risks
{risks}
## Rollout
{rollout}
## Later
{later}
## Verification
{verification}
## Revision log
{revisions}
```

Plans over about 300 lines also list the parts or releases, one line each, under the summary.

## Rules that save the plan

- Make the first checkpoint a tracer bullet: one slice finished end to end, the rest as empty shells.
- Verification lists commands, scenarios with pass conditions (including something that must be absent), where the behaviour is real (production mode, narrow screen, live address), and follow-ups such as docs, handover note and a record per part.
- Update {progress} after every part.

## When a part needs a step list

Only for a part too big to hand over whole: break it into tickable steps under that part. Size a step so that you can see it work before the next one starts, and leave no piece that nothing uses. Then read {asks} again and look for a request that no step serves.
