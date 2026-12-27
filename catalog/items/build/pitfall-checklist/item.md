---
name: pitfall-checklist
description: "Use when the same mistake keeps coming back and you want a quick list to check before code is committed. Built only from real bugs, each line with how to detect it and where it is enforced."
---
# Pitfall checklist

A short list kept in the repository, where every line comes from a mistake that happened there. You read it before work and walk the diff against it before committing. Advice with no incident behind it does not go in: a few such lines and people stop reading.

It is not a lookup table for puzzling error messages, and not a postmortem or bug backlog.

## Set it up

1. Look for an existing list near the project instructions and extend it. Otherwise agree a path with the user.
2. Point to it from the instruction file, so it is read at the start of work.
3. Start empty. Borrowed starter lines are exactly the noise to avoid.

## The row

| Line | What happened | Detect | Enforced by |
|---|---|---|---|
| Short rule, as a command | One sentence and the date | A command, search or manual step | test, lint, script, review or none |

A row nobody can detect is a wish. Sharpen it until someone can run or look for something. Leave secrets and personal data out of the incident sentence.

Invented examples, to show the shape only. Do not copy them in:

| Line | What happened | Detect | Enforced by |
|---|---|---|---|
| Run date tests in two time zones | A test passed locally and failed in another zone | run the suite with two zone settings | pipeline |
| Read shared append-only lists after a merge | A clean auto-merge left entries in the wrong order | compare the list order after merging | review |
| Close files before test cleanup | Deleting an open file failed on one operating system only | run the suite on each supported system | none |

## Adding a line

After a bug is fixed, propose one row. State the trap broadly enough to catch its next instance and narrowly enough to check. Show the row to the user; it goes in only when they approve it.

## Before committing

1. Go through every row and decide whether the diff can touch that trap.
2. For each that can, run its detection yourself. A green result someone else reported does not count.
3. Report each as pass, fail or not applicable. Do not raise a timeout or loosen a check to turn a fail into a pass.
4. A line marked "none" under Enforced by gets a manual look every time.

## Keeping it short

- Aim for no more than 15 to 20 rows.
- A check beats a written rule. Prove a new check fails on a disposable copy that has the mistake, then shrink the row to a pointer or remove it.
- Merge duplicates. Remove rows whose code is gone, after confirming with the user.
- A standing convention with an enforced location belongs in the project's conventions table, if it has one.

## When it goes wrong

- The list keeps growing and nobody reads it: move enforced rows out first.
- The same mistake returns despite its row: the detection did not catch it. Fix the detection, not the wording.
