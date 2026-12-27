---
name: onboard-greenfield
description: "Use when a new app or project starts from an empty directory and needs groundwork before code: hard questions with kill conditions, a stack choice and a planned layout."
argument-hint: "[idea in one line]"
---
# Onboard greenfield

Idea: $ARGUMENTS

Plan only. This run writes no project file, installs nothing and sets no remote.

## When to use

- You want to start a new app or service in an empty folder or bare skeleton.
- You have an idea and want the project set up properly from day 0.

## Not for

- An existing codebase.
- Choosing a stack as the only question.
- Building the features; that is the normal build step.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | one new project |
| scope | plan only |
| roles | none |
| gate | plan at the brief and at the stack; per-action before any web fetch |
| isolation | none |

1. Brief: what it is, who it is for, what "working" means in two weeks. Wait until the user agrees with one paragraph.
2. Ask one question per turn, with your recommended answer. With each, have the user state the answer that would kill the project, before they answer. Cover: team now and in 12 months; release cadence; public product, internal tool or content site; traffic in a year; hire for the stack or learn it; monthly spend ceiling; three measurable success numbers (such as response time, page load, uptime). If a kill condition fires, end with "do not build" and the reason.
3. Choose the stack from those answers. A small team favours one deployable unit; search traffic and internal use call for different shapes; existing skills win unless there is a stated reason. Offer options only where the choice is real. Check versions in official pages if the user allows a fetch; otherwise mark them "not checked". No paid service without a stated cost.
4. Plan the skeleton: layout, one lint, one type check, one real test, one run script, and one verify command the project owns that runs the checks. Print an instruction file of at most 60 lines (what it is, commands, conventions, hard noes), an ignore list including env files and agent scratch folders, and an example env file with names only. If a project-starting skill is installed, let it write this text. Two agent instruction files, if both exist, carry the same content.
5. Draft the first decision record for the stack: what, why, what would reopen it.
6. Print a CI plan: lint, types and tests on push. Deploy stages wait until there is something to deploy and the user asks.
7. Name the few catalog items and tool connections this project needs, not a whole set.
8. Day 0 ends with no project skills (write one only after the same procedure has happened twice), at most one rule line pointing to a playbook index, and lesson capture on.

## Stops

- The brief or a key question has no answer: record it as the blocker; do not plan around it.
- A kill condition fires.
- The folder already holds a working application.
- The user asks you to write the files now: end the plan first and tell them this would be a direct write, not a reviewed proposal. Then write only as a separate task, through the host's own write prompt.

## Done means

- The brief is agreed and the questions are answered, or the run ended with a reason.
- The stack is confirmed and exactly one verify command is named.
- Every printed command exists in current documentation or is marked "not checked".
- No project skill was created.
- Any lesson worth keeping was handed to wrap-up.

## Failure modes

- Your favourite stack is presented as the default.
- A long instruction file fills with general advice.
- Deploy and infrastructure are set up before there is a product.
- A decision record describes intent as though it were built.
