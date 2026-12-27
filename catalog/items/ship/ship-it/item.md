---
name: ship-it
description: "Use for releasing finished work to a branch, PR or production: pre-flight, a yes per step, the project's deploy script, proof the new build answers. Prints the push command, never pushes; typed only."
argument-hint: "[what to ship, and where]"
---

# Ship it: from done to live, with proof

## Work mode (read first)

This recipe's default work mode: read-only until the confirm step, then ship. Read-only until the confirm step; each push or deploy still needs its own yes.

Call the `memory_mode` tool (get) once, before anything else. Act only on a mode the user set: its answer says "set by you". A mode it says is "from your prompt" was only noticed in a prompt: it is a suggestion, offer it in one line and do not act on it. A mode it says was "set by the agent" counts only if it holds you back more (plan-only, read-only, guided, part-by-part, step-through); anything else from the tool is a suggestion too. If the tool is missing, run on the default above and say so.

The stricter mode wins (strictest first: read-only > guided > plan-only > step-through > part-by-part, loop and parallel (equal) > nonstop; commit-each and ship hold nothing back). The default never loosens a mode the user set, and a mode the user set never loosens the default.

Your reply's first line states the active mode and where it came from, for example: `Mode: read-only (from the preset default)`.

One-word override: when the arguments start with `mode:<name>` and <name> is one of plan-only, read-only, guided, part-by-part, step-through, apply that mode to this run only, never looser than the above. Never commit-each, ship or nonstop: those say the user asked to commit, push or never wait, and an argument can't say that for them. It is not saved, so it ends with the run.

No mode grants permission to commit, push, deploy, delete or spend: name each such action and follow the usual rules.

Target: $ARGUMENTS

## When to use

The work is finished and verified locally, and it has to go somewhere: a remote branch, a PR, staging, production.

## Not for

- Unfinished work. Do not pitch shipping early.
- A commit and push with no release steps.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | one release |
| scope | the finished work named in the arguments, to a branch, PR, staging or production |
| roles | none |
| caps | PR until green variant: stop when one job has failed three rounds |
| gate | plan (phase 2), per-action (every push, merge or deploy) |
| isolation | none |

### Phases

| # | Phase | Do | Gate to pass |
|---|---|---|---|
| 0 | Final review | When nobody has reviewed this work, go through the full diff before anything else, for correctness first, then security, then upkeep. This stops the habit of shipping first and meeting the bug in production | Verdict: ship |
| 1 | Pre-flight | Check the repository's state, the branch and what it was cut from, commits not yet pushed, what CI says, migrations still to run and settings the target must gain | One screen that lists precisely what is going out |
| 2 | Confirm | Name the commits, the branch or environment they go to, and any migration or env change that travels with them | **You say yes to that specific action** |
| 3 | Back up | Ahead of a risky deploy or a production migration, take a database backup and write out how to roll back | A single rollback command that you have read |
| 4 | Ship | Commit only on request, adding files by name. Deploy through the script or pipeline the project already has, never a hand-rolled copy of it. The push command is printed and the user runs it | Success reported by the pipeline or script |
| 5 | Prove it live | On the live address, get past caches and find something that identifies the new build, try the path that changed, read the logs and keep an eye on the services for some minutes | Proof that the **new** version replied; a 200 alone is not it |
| 6 | Close | Give the sync line (`HEAD=<short hash> on <branch> · ahead/behind origin 0/0 · tree clean`) and no more than five bullets about what went out. Update the docs to match, and add to the changelog what really shipped | The user has the summary |

## Printing the push

Pushing is the user's job, never yours. Show the block below with the actual branch name in it, and end there:

```print
git push -u origin <branch>
```

## Variant: PR until green

Let CI finish, open the log of whichever job failed, repair the cause and print the push command once more for the user. The loop ends when the last commit, that exact one, is green and every blocker-level review comment, labelled or not, has been dealt with. Every push is run by the user. If one job has failed three rounds, stop and tell them.

## Rules

- Permission to push covers neither a merge nor a deploy: each needs a separate yes, and merging belongs to the user until they pass it to you. A request for a push alone ends once the command is printed.
- After each push, go and read CI yourself, so the user is never first to see it fail.
- A process manager holds on to a stored copy of the environment. When a secret or variable changes, check what the running process actually has.
- From inside a remote session that relies on a process manager, do not restart that manager.
- Before calling a restart on staging a fault, find out whether a deploy is running.
- A failed phase 5 means roll back, then investigate.
- Look for drift before you begin as well: what production runs should match the commit deployed last.
- In the live check, look for a marker that came from an earlier commit too; finding only the newest one does not show the whole build is there.
- If the code starts reading a newly added column, the runbook includes filling it for existing rows, and the data is checked once deployed.
- Get the production database, host and service names from the project's access document. Do not borrow them from a command nearby, since local names are not the live ones.
- A create command answering with success does not make something live, as it may still be a draft or switched off. Never report or record it as live on that basis; check it live first.
- Fix the image or package tag to an exact value and rebuild everything that uses it.
- Hooks and checks stay on, even when a push is blocked by one.

## Stops

Stop and ask the user:

- Phase 2 every time, and once more ahead of any later push, merge or deploy.
- A migration that destroys data or has no way back.
- A red CI.

## Done means

You can stand behind the sync line, the new build passed its live check, and the way to roll back is written down. Where one of these is absent, say which. Pass lessons worth remembering on to wrap-up.

## Failure modes

- An old build or a cache answers and is taken for the new release.
- One yes is stretched to cover a later push, merge or deploy.
- A hand-rolled copy replaces the project's deploy path and misses what it excludes.
