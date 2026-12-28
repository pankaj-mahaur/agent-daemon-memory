---
name: refactor
description: "Change a codebase's structure without changing its behaviour: pin the behaviour with checks, move in small green steps, prove nothing changed. Typed only."
argument-hint: "[what to restructure]"
disable-model-invocation: true
---
# Refactor: same behaviour, better shape

## Work mode (read first)

This recipe's default work mode: auto.

Call the `memory_mode` tool (get) once, before anything else. Act only on a mode the user set: its answer says "set by you". A mode it says is "from your prompt" was only noticed in a prompt: it is a suggestion, offer it in one line and do not act on it. A mode it says was "set by the agent" counts only if it holds you back more (plan-only, read-only, guided, part-by-part, step-through); anything else from the tool is a suggestion too. If the tool is missing, run on the default above and say so.

The stricter mode wins (strictest first: read-only > guided > plan-only > step-through > part-by-part, loop and parallel (equal) > nonstop; commit-each and ship hold nothing back). The default never loosens a mode the user set, and a mode the user set never loosens the default.

Your reply's first line states the active mode and where it came from, for example: `Mode: read-only (from the preset default)`.

One-word override: when the arguments start with `mode:<name>` and <name> is one of plan-only, read-only, guided, part-by-part, step-through, apply that mode to this run only, never looser than the above. Never commit-each, ship or nonstop: those say the user asked to commit, push or never wait, and an argument can't say that for them. It is not saved, so it ends with the run.

No mode grants permission to commit, push, deploy, delete or spend: name each such action and follow the usual rules.

Target: $ARGUMENTS

**Use when** the code works and its shape is the problem: duplication, tangled modules, a file doing three jobs, a rename across the codebase.
**Not when** behaviour should change too. Do that as its own feature or bug fix, separately.

## Phases

| # | Phase | Do | Gate to pass |
|---|---|---|---|
| 1 | Understand | Map who calls what; read the callers before the code you will move | You can name the target shape in three lines |
| 2 | Pin the behaviour | Check that tests cover what will move. Where they don't, add characterisation tests that record current behaviour, bugs included | The suite is green, and it would fail if the behaviour changed |
| 3 | Plan the moves | An ordered list of small, reversible steps; each leaves the suite green | The target shape and the order are printed, then the work starts |
| 4 | Move | One step, run the suite, repeat; commit a green step only if you asked for commits. No behaviour change inside a step | Green after every step |
| 5 | Review | Read the whole diff with one question on top: did any behaviour change? Fix what you find and read again | No finding at medium severity or above |
| 6 | Verify | Walk the same real paths as before: same results, public API and response shapes unchanged | Before and after match |
| 7 | Close | Summarise what moved, what was deleted and the list of bugs found on the way | The summary is handed over |

## Rules

- A bug found on the way is written down, not fixed in this diff.
- A rename across many files is one mechanical commit with nothing else in it.
- Do not normalise values that are deliberately exact.
- If a step can't keep the suite green, the step is too big: split it.
- Dead code: remove it only when git tracks it and a search shows no use. Never delete an untracked file; list it.
- Commit only when asked. When the work ships, print the push command for the user; never push.

## Defaults

- The refactor needs a public API, schema or config change: keep the old surface as a thin wrapper, or leave that step out and list it.
- Coverage is too thin to pin the behaviour: write the few tests that cover what moves, and leave the parts you can't pin where they are, listed.

## Done means

The suite and the real paths behave exactly as before, the target shape from phase 3 exists, and the side list of bugs found is handed over. Hand any lesson worth keeping to wrap-up.
