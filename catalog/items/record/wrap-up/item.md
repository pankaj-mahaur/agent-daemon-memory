---
name: wrap-up
description: "Use when you finish: update the docs to what shipped, propose lessons, commit when you say, list what was left open and write a handoff. Typed only."
argument-hint: "[what you are wrapping up]"
---

# Wrap-up: close the work so nobody has to ask

Wrapping up: $ARGUMENTS

## When to use

Use when a day's work or a task is coming to an end. Each closing step should happen without a separate request from you.
A recap as a session starts, or a status halfway, belongs to the `bearings` recipe.
No commit and no push happens before your word.

## Not for

- A recap at the start of a session or a status in the middle.
- Bringing documents up to one change only.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | one day's work or one task |
| scope | what this session altered or left open |
| roles | none |
| gate | review (lessons are saved only if you agree), per-action (a commit, a new skill or doc file) |
| isolation | none |

### Phases

| # | Phase | Do | Gate to pass |
|---|---|---|---|
| 1 | State | List what this session altered (files, commits), anything uncommitted, and anything running or still costing money | A list of facts |
| 2 | Docs | Update the project's docs to match **what shipped** rather than the plan, touching only those the change left stale | Every edited doc agrees with the code |
| 3 | Lessons | Offer for review each correction the user made, trap hit or routine repeated; store none on your own | Offers listed; saved only if you agree |
| 4 | Final look | Code changed but unreviewed? Review the diff and report nothing you did not observe | A verdict |
| 5 | Commit | **On your cue**, stage named files and commit, saying what the commit holds | Tree state reported |
| 6 | Recap | Five bullets at most on changes, proof and remainder. If asked, add a line for time tracking or a plain note for someone senior | Delivered |
| 7 | Handoff | For work that goes on, write down the goal, progress, choices with reasons, the very next step and any blocker | The files alone are enough tomorrow |

To publish, print the line for you to run. Never run it:

```print
git push -u origin <branch>
```

### Rules

- A doc states only what exists; describing something unbuilt is a documentation bug.
- Work with the docs the project has, and create a new one only on request.
- A trivial session earns two lines of recap, no more.
- For each dev server or tunnel you opened: shut it down, or report it as running and name its port.
- The recap names deleted files or code and why they went.

## Stops

- Stop and ask before writing a new skill or doc file.
- Stop and ask before a commit.

## Done means

Documents agree with the code, each lesson is either offered or knowingly dropped, the state of the tree is reported, and the handoff is enough for a fresh session tomorrow. Lessons worth keeping leave through this wrap-up.

## Failure modes

- Logging unshipped work in a changelog.
- Closing a tiny session at great length.
- Saying nothing about a server or tunnel left up.
