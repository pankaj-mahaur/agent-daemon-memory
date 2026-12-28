---
name: recon
description: "Learn the current state of the code and the repo before proposing or changing anything: where the change goes, what to reuse, and the baseline. Typed only."
argument-hint: "[the change you are about to make]"
disable-model-invocation: true
---
# Recon: look before you propose

Change: $ARGUMENTS

**Use when** you are about to propose or make a change in code you have not just read.
It stops the two common wastes: rebuilding a helper that already exists, and acting on a state that changed since the last session.
Read-only: it searches and reads, and writes no file.

## Steps

1. **Project rules.** Read the project's agent instruction file and any structure or architecture note.
2. **Live state.** Working tree status, the current branch, the last five commits. Is anything uncommitted that is not yours? Is a dev server already running?
3. **Find the area.** Search before reading: grep or a code index for code, a docs search for docs. Open only the files the change touches and their direct callers.
4. **Find what already exists.** Search for a helper, hook, component or endpoint that already does the job. Note the naming and layout of the nearest neighbour.
5. **Find the checks.** Which test, lint, type and build commands exist, and do they pass right now? Record a baseline so a later failure can be told apart from an old one.

## Output

Five lines in chat, no file:

- where the change goes (files)
- what to reuse
- the baseline (tests and build: pass, or which fail already)
- unknowns that need research or a spike
- anything surprising in the repo state

## Rules

- Recon is a search, not a tour. Stop reading when you can name the files.
- The working tree wins over a recap or a note.

## Defaults

- The tree holds uncommitted work that is not yours: name the files, and plan the change so it doesn't touch them (a worktree if it must).
- A dev server is already running: reuse it, and don't stop it.

## Done means

You can name the files you will touch and the check that will prove the change. If you cannot, recon is not finished. Hand any lesson worth keeping to wrap-up.

## Failure modes

- Reading twenty files to feel safe.
- Trusting a recap or a memory note over the working tree.
- Skipping the baseline, then spending an hour on a test that was already red.
