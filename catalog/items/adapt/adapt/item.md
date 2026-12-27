---
name: adapt
description: "Use when you cannot tell how to begin tailoring these skills and rules to your repo. Reads the project as it is now, recommends a single route and the command to type, and stops there."
argument-hint: "[what changed or what you want]"
---
# Adapt

One question, one answer: which adaptation route fits this project now. You name it; the person types it.

## When to use

- You want the catalog to fit this project and do not know where to begin.
- Something changed (new project, new stack, a new field, a setup that drifted) and the next move is unclear.

## Not for

- Choosing the items themselves once you know that is the job. Use <<item:kit>>.
- Running any route: each one owns its steps.
- A recap of where the work stands.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | light |
| scope | project |
| roles | none |
| gate | decision |
| isolation | none |

1. Make at most 6 read-only checks, and name any source that was missing:
   - agent instruction files and project skills: present or not
   - project add-ons: how many and how large
   - the last project profile or status notes: their date or revision against the current head
   - dependency files: whether they match the stack the notes name
   - the last handover, checked against the working tree and branch (the tree wins; say so)
   - proposals still waiting for a decision
2. Read the host's list of installed skills and commands, and the catalog's installed list if there is one. Match each route below to an installed item by its use-when line. Never name one that is not there.
3. Collect every row that fits, from the person's words and the checks. If one of them matches the person's own words, take it:

| Situation | Route |
|---|---|
| Nothing built yet | greenfield onboarding |
| Existing code, never set up for the agent | onboarding |
| Build or tests will not go green on a first setup | environment health |
| The work enters a new field with its own rules | field intake |
| Set up, but something the project needs to know is missing | gap finding |
| Stack changed, or too many or wrong items | <<item:kit>> |
| The host's tools and connectors are the question | <<item:capability-audit>> |
| Project notes and add-ons have gone stale | refresh |
| Works, but is noisy, slow or heavy | tune-up |

4. Reply in at most four lines: project and folder, the evidence, the one route with its exact command, and what it will touch.

```text
<project> at <folder>
Seen: <file or observation>
Next: <command>
It will: <read only, or what it writes>
```

## Stops

- Two or more rows still fit and the person's words do not pick one: ask one question that separates them.
- The route is not installed: say so and name the closest thing that is, or none.
- The person has not typed the command: start nothing.

## Done means

- Exactly one route and one command were given, with the observation behind it.
- No file changed and nothing ran beyond reading.
- Any lesson worth keeping was offered at wrap-up.

Check: the command you printed exists in this installation.

## Failure modes

- Answering from the memory of the conversation instead of the files and tree.
- Offering a menu, which hands the choice back to the person.
- Starting the route because it looked obvious.
