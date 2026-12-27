---
name: onboard
description: "Use when you inherit, join or take over an existing codebase and want to get up to speed before real work. Studies it and fits the assistant's rules and skills to it, over several sessions."
---
# Onboard a project

The goal is an assistant set up well enough for this project, not every gap closed. Each session does a small part and leaves a ledger for the next.

## When to use

- You are taking on an existing codebase and will work in it for more than one sitting.
- A new teammate needs the project and the assistant setup together.
- "Continue onboarding where we stopped."

## Not for

- Getting oriented in one sitting before an edit: use recon.
- Judging an outside repository to borrow from: use adopt-repo.
- A project that does not exist yet: use onboard-greenfield.
- Setting up a new machine.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | heavy |
| scope | one existing project, one stage or two per session |
| roles | none |
| gate | ask before each stage, and nothing is written unapproved |
| isolation | none |

1. Read the last ledger or handoff and the live git state. Recap in a few lines: where it stopped, what changed since, the next stage. If a stage was named when typing the command, take that one.
2. Ask before starting the stage. A stage the user puts off is skipped.
3. Run the stage. Each stage belongs to its own item. If that item is not installed, print its purpose from the table in one line, do the fallback if the table gives one, and move on.

| Stage | Session | What runs | Purpose | What comes out |
|---|---|---|---|---|
| 0 Wire | 1 | <<item:wire-sheet>> | show how to connect the tools | printed commands only, no proposals |
| 1 Study | 1 | <<item:study>>, then a confirm round | learn how the project really works | the shortlist below, a project map if none exists, up to 3 learnings |
| 2 Needs | 1 or 2 | the `needs` item | ask what the files cannot tell | a learning per answer, up to 2 rule suggestions |
| 3 Gaps | 2 | the `gaps` item | find and rank what the setup lacks | a gap register; backlog lines only if a backlog file is set up |
| 4 Craft | 2 onward | <<item:craft>> | turn one gap into an artifact | at most 2 artifacts per session |
| 5 Prove | later | no item: trial cases you run | check that the top skill helps | evidence that it helps |
| 6 Steady | ongoing | no item: a manual review | keep the setup current | current profile |

Without the `needs` item, ask the user what slows them down here and what must never happen. Without the `gaps` item, list each gap with its evidence and cost, ranked, so stage 4 has a list. In stage 5, write a few real tasks and compare results with and without the top skill. In stage 6, after notable changes or a release, recheck the artifacts against the code and propose edits.

4. Make the first study output a shortlist of what cannot be worked out from the code: odd commands, unusual conventions, traps, places where the readme disagrees with the manifest. Each line names its evidence. Turn lines into proposals. Do not write a repository overview or architecture tour unasked: generated overviews cost context and have not shown a reliable gain. Read `references/recon-checklist.md` first.
5. When crafting, take the cheapest form that works: a rule line, then a checklist or index, then an add-on, then a new skill. No new skill in the first session without evidence that the procedure repeats.
6. Stay read-only until the user agrees: change no file before that. Print or propose each file for review. Never rewrite an existing instruction file: propose an edit. At most 3 proposals per session besides learnings.
7. Keep the listing text of anything generated short, at most half of what your tool allows for its skill list.
8. Stop when the top remaining gap is not worth its cost, or after 4 artifacts, whichever comes first. Say so and park the rest. Three to five sessions is typical.
9. End the session with a handoff note that the user approves, holding the ledger. It stays private to the machine and fits in one note.

```text
stage: <number and name>
done: <stages>
next: <one action>
artifacts: <name, kind, version, date verified>
profile: <commit hash and date>
last refresh: <date>   last tune-up: <date>
parked: <gaps>
```

A team that wants this visible adds a docs page by hand. For a written guide, only on request, ask who reads it and use <<item:onboarding-guide>>. Before the guide calls setup done, verify each phase in a clean checkout; run setup commands only with the user's agreement and after reading the script.

## Stops

- A stage or proposal the user has not agreed to: leave it unwritten.
- A secret turns up in any file: say where, and never copy it.
- A source is silent on a fact: write TBD.

## Done means

- The ledger names the next stage, or the stop rule was stated with the parked gaps.
- Every file written came from a proposal the user applied.
- Lessons go to wrap-up.

## Failure modes

- Finished stages redone because the ledger was not read.
- The readme's command trusted over the manifest's.
- Every gap chased long after the value ran out.
