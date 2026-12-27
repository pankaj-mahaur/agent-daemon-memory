---
name: tune-up
description: "Use when skills, rules and lessons have piled up and the setup needs pruning, or a cleanup needs a one-page report. Shows size before and after, keep or retire calls and at most five actions."
argument-hint: "[quick|full] [steps to run]"
---
# Tune-up

A periodic pass so lessons, rules and skills do not only grow. No skill, rule or lesson changes until the user accepts a proposal; until then the pass writes only its report. Each step belongs to another item; run it, do not redo it here.

## When to use

- A release shipped, a month passed or about twenty sessions went by.
- The skill list feels bloated or listing space is tight.
- A cleanup of the setup is ending or done and its result should fit on one page.

## Not for

- One skill that misfired: repair that skill.
- Finding capability you lack.
- Taking updates from a catalog.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | quick, or full |
| scope | project |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Find the last tune-up report, by default the newest in `docs/tune-up/`. None: say there is no baseline. If the cleanup is already done, take its numbers and findings and go straight to step 8; otherwise agree which steps run.
2. Footprint: record listing characters of generated skills (starting budget 1,500), new skills this week (budget 3), project and user skill counts, instruction file lines (budget 200) and always-on rule lines. <<item:context-budget-audit>> can supply these.
3. Overlap: <<item:skill-doctor>> across project, user and catalog items. Each pair at 0.45 or more gets a choice: merge, or keep both and state how they differ.
4. Use: <<item:skill-stocktake>>. Quick covers what changed since last time.
5. Optional check that items are followed, which costs tokens: print the estimate and get a yes first. At most 2 items, each on a small task in a disposable sandbox, requested in everyday words. Note which expected steps happened. Where a step that must happen was skipped, propose an enforcing check or hook, not more prose.
6. Lessons: <<item:retest-lessons>>. What it finds stale is a candidate action.
7. Rules: <<item:rules-distill>>. Offer what it drafts as an action.
8. Write the report, in the form `references/report-template.md` gives, to `docs/tune-up/<date>.md` unless the project keeps these elsewhere, tell the user the path, and offer the actions. Hand an accepted fix to <<item:skill-repair>> where it applies. Print a reminder for the next run; schedule nothing.

## Stops

- The user has not accepted an action: change no skill or rule.
- A removal the project's retirement rules do not allow: list it as a candidate.
- A step's item is not installed: mark the step skipped.

## Done means

- The report shows before numbers, expected after numbers and at most 5 actions, best first, at most 3 of them other than a lesson or recurring mistake. "Nothing to do" is a valid end.
- Skipped steps are named.
- A lesson about the pass itself was handed to wrap-up.

Check: each action cites a number or a finding, from a step that ran or from the cleanup already done.

## Failure modes

- Retiring a rare but critical rule because it is seldom used.
- Judging an item by who wrote it.
- A list of twenty actions that nobody takes.
