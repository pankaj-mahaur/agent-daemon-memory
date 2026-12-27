---
name: preset-recipes
description: "Use when you retype the same release, fix or review steps in a project and want one short command that follows its own rules. Ten preset recipes, with the values each needs and where each stops."
---
# Project preset recipes

Read when: you want a repo-specific ship, fix, review, release or similar preset.

A project preset is a thin add-on: it chains workflows that already exist and fills in this project's settings. This page is a source for writing one. "Ship it" is a request to ship, not to write a preset.

## How to write one

1. Pick the recipe that fits. If two fit, take the narrower.
2. Take the needed values from the project's own files or profile. Ask for a missing one; never invent it.
3. Check that each chained item exists on your host. Where none does, write the step out.
4. Give the preset trigger phrases, ordered phases with one clear output each, stop conditions, caps and a "done means" line.
5. Show the draft as text for the user to accept and save in your host's workflow format.

## Build and fix

| Recipe | Chains | Needs | Stops and caps |
|---|---|---|---|
| feature-here | a build workflow, then implementation | check commands, map of helpers, protected areas | one wave of work per part |
| fix-here | a fix workflow with <<item:debug-triage>> | services, log locations, known intermittent failures | after two disproved hypotheses, step back and rethink |
| migrate-here | the schema change, with migration-rerun-loop-recovery for reruns | migration tool, rollback note rule | shared environments only move forward |

## Ship and review

| Recipe | Chains | Needs | Stops and caps |
|---|---|---|---|
| ship-here | ship-it, then the deploy steps | gates, host facts, rollback steps | shows push and deploy commands and runs none; stops on a failed check or missing backup |
| review-here | final-review plus a deeper pass | gates, severity words, scope | at most 3 rounds |
| release-here | release-cut, write-release-notes | changelog style, every place holding the version | explicit go before tagging |

## Content, evidence and people

| Recipe | Chains | Needs | Stops and caps |
|---|---|---|---|
| publish-here | article-pipeline, a publish checklist | voice, review panel, channels | draft, review, then publish |
| audit-prep-here | evidence gathering | where evidence lives | experimental; states it is not legal or compliance advice and has the user accept that first |
| episode-here | video-pipeline, short or long form | series and caption style | consent before using a real person or voice |
| onboard-teammate | first-day tour, environment check, conventions-card | project profile and record of past work | fits one session |

## Rules every preset carries

- Each phase ends by offering exactly one next step.
- Decisions are numbered so they can be answered by number.
- A state file records progress as part N of M, because work spans days and context gets compacted.
- A garbled or dictated request is restated in one line before acting.
- A yes to push is not a yes to deploy; each irreversible step needs its own.
- A loop has a check that decides pass, a hard cap (by default 5 rounds or 2 hours, tighter where a row says so) and a stop when rounds stop improving. A capped run is reported as capped, not finished.
- A preset that writes code or several files has a gate on the plan or on each part, and a separate one for each thing sent, published or paid for.
- Name no model; a role names a tier or inherits.
- Say what a host cannot do, since behaviour depends on the tool.

## Mistakes that cost most

- Chaining an item that does not exist: the preset fails halfway through real work.
- A missing stop before commit, push, deploy or anything live.
- A recipe that runs commands the user only asked to see.
- Baking one person's habits or phrasing into a team preset.
