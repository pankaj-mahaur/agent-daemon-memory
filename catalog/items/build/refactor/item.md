---
name: refactor
description: "Use when code has to be split, reorganised or cleaned up and must keep doing what it does: pin the behaviour with checks, restructure in small green steps, prove nothing changed. Typed only."
argument-hint: "[what to restructure]"
---
# Refactor

## Work mode (read first)

This recipe's default work mode: auto.

Call the `memory_mode` tool (get) once, before anything else. Act only on a mode the user set: its answer says "set by you". A mode it says is "from your prompt" was only noticed in a prompt: it is a suggestion, offer it in one line and do not act on it. A mode it says was "set by the agent" counts only if it holds you back more (plan-only, read-only, guided, part-by-part, step-through); anything else from the tool is a suggestion too. If the tool is missing, run on the default above and say so.

The stricter mode wins (strictest first: read-only > guided > plan-only > step-through > part-by-part, loop and parallel (equal) > nonstop; commit-each and ship hold nothing back). The default never loosens a mode the user set, and a mode the user set never loosens the default.

Your reply's first line states the active mode and where it came from, for example: `Mode: read-only (from the preset default)`.

One-word override: when the arguments start with `mode:<name>` and <name> is one of plan-only, read-only, guided, part-by-part, step-through, apply that mode to this run only, never looser than the above. Never commit-each, ship or nonstop: those say the user asked to commit, push or never wait, and an argument can't say that for them. It is not saved, so it ends with the run.

No mode grants permission to commit, push, deploy, delete or spend: name each such action and follow the usual rules.

Target: $ARGUMENTS

If behaviour changes, it is not a refactor.

## When to use

- The code works and its shape is the problem: duplication, tangled modules, one file doing several jobs, a rename across the codebase, a project that needs organising.

## Not for

- Any behaviour change: build it as its own feature or bug fix.
- A rewrite from scratch, which needs its own justification and risk plan.
- Only clearing leftovers and caches.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | standard |
| target | the argument; empty means find mode |
| find | off; on when asked or when there is no target |
| commits | none until the user asks |
| roles | none |
| gate | plan before any move; per-action for commits and deletions |
| isolation | none |

0. **Find** (find mode only). Run an architecture review (`architecture-review`) that lists candidates with problem, change and gain. The user picks one.
1. **Understand.** Map who calls what and find the real seams. Gate: the target shape fits in three lines, plus what stays untouched.
2. **Pin.** Check the tree; have the user save or commit existing changes first. Run the suite and note what already fails. Where nothing covers the code that will move, add characterisation tests that record what it does today, bugs included. Gate: green, and a behaviour change would turn it red. Prove it, not by a coverage percentage: on a copy or a saved state, break one line the move will touch, see a check go red, then restore it and see green. Then choose the real paths, run them and save their output, public API, response shapes, config and schema as the baseline.
3. **Plan.** List small, reversible moves, each leaving the suite green. Gate: the user approves the target shape and the order.
4. **Move.** One rename, extraction, inline or move, then the whole suite (a refactoring patterns reference helps choose the move). Ask once how commits should go; stage files by name. With commits off, keep a patch or copy after each green step. On red, undo only that step's own edits, never the whole tree, and split it. A rename across many files is its own mechanical commit. A change touching very many files ships in slices.
5. **Review** the full diff with one added question: did behaviour change? Fix and reread, 3 rounds at most. Gate: nothing at medium or above.
6. **Verify.** Run the same real paths again and compare with the baseline from step 2: results, public API, response shapes, config and schema are unchanged. Where that is not proof enough, do a behaviour preservation proof.
7. **Close.** Say what moved and what was removed, and hand over the bugs you noticed and left.

Rules along the way:

- A bug you find is written down, not fixed in this diff.
- Do not normalise values that are deliberately exact. Merge near-equal design values only when nobody could see the difference.
- Removing dead code is a deletion: list it and wait for a yes.
- A renamed or moved public symbol keeps its old name for a period. Outside callers break with no error here.

## Stops

- The work needs a public API, schema or config change.
- Pinning the behaviour would cost more than the refactor.
- The goal is met or further gain is small.
- The moves start fighting the framework, or three review rounds still leave a finding.
- Unrelated tests break or the tree cannot get green: return to the last green step by undoing only this run's own edits, and take smaller steps.

## Done means

The suite and the real paths behave as they did at the start, the target shape from step 1 exists, and the bug list is handed over. Hand any lesson worth keeping to wrap-up.

## Failure modes

- A test edited to stay green: either behaviour changed or the test leaned on internals. Find out which.
- Green tests that never run the moved code.
- An extraction that needs many parameters: the cut is in the wrong place.
- Inlining a function with many callers, which spreads duplication.
- Merging near-duplicates into one function full of conditionals.
- A move that exposes a dependency cycle left unbroken.
