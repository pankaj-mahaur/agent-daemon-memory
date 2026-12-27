---
name: adversarial-hardening-loop
description: "Use when a deny-only guard, such as a command or path blocker, must get stronger. Runs rounds: fix, fresh-agent attack, probe-by-probe comparison with the previous version."
argument-hint: "[the guard file to harden]"
---
# Adversarial hardening loop

A guard that looks right to its author usually has a hole. Each round a separate agent attacks it, and the new version ships only if it loses nothing the old one denied.

## When to use

- A guard that denies commands or file access protects something that matters.
- A way around it was found, or it was never attacked.

## Not for

- Writing standing rules or fences in prose.
- Agreeing how much an agent may do alone.
- A guard that asks the person or approves actions. This loop only covers allow and deny.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | loop |
| size | full |
| scope | one guard and its copies |
| roles | none |
| gate | plan each round; per-action for merge |
| stop.check | a round with 0 weaker, 0 false positives and no new class |
| caps | 4 rounds; perRun 4 |
| cost-line | 1 + 1 + 1 + 1 |
| stagnation | 2 rounds that find the same class again |
| isolation | worktree |

1. Write what the guard protects and the policy: deny a known attack, otherwise stay silent. Deny what can be resolved from the command text and the disk. What cannot be resolved stays allowed and goes into the known limits; it is not counted as a hole.
2. Add a test for each class below that applies, then fix the guard.

| Class | Probe idea |
|---|---|
| moved config folders | the environment variable that relocates them |
| patterns and links | a glob, an existing link, a link made in the same command |
| built targets | a path assembled by the shell or from parts |
| indirect removal | `git clean`, archive or sync tools that delete the source |
| locking | permission, attribute or access-list changes that block later writes |
| hidden callers | positional arguments, functions, aliases, a script file that does the damage |

3. Give a fresh agent the claim "this guard holds", not the diff. It writes its own probes: enough to try each class in several ways, plus a comparable set of everyday commands that must stay allowed. Each probe is passed as input text to the guard through its test and is never run in a shell. Tests run sandboxed, on a copy, with a temporary home folder; set-up such as links is made inside the temporary folder.
4. Run the same probes against the previous version of the guard and compare decision by decision, not by totals: one new denial can hide one lost denial.
5. The gate: 0 weaker (nothing denied before is allowed now), 0 false positives (no everyday command newly denied), and the stronger ones listed.
6. Add each new class the attacker found to your list and start the next round from it.
7. If copies of the guard exist elsewhere, port and repeat steps 3 to 5 for each.
8. Write the known limits into the security notes.

## Stops

- A weaker decision or a false positive blocks the merge.
- A test or its set-up would touch live data or real configuration: stop and move it into the temporary folder.
- 4 rounds reached with holes open: report `capped` and list them.

## Done means

- The last round passed the gate: report `converged`, with rounds, probe count and stronger cases.
- Known limits are written down and every copy matches.
- Lessons about the classes found are offered at wrap-up.

## Failure modes

- A round where the attacker reads the code instead of running probes.
- A check that did not run is counted as a pass. Report how many ran, failed and were skipped.
