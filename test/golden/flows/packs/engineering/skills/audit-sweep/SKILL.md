---
name: audit-sweep
description: "Work through an existing list of findings (audit, review, lint or dependency backlog) chunk by chunk: highest severity first, one concern per commit, a progress file that survives sessions. Typed only."
argument-hint: "[findings list or file]"
disable-model-invocation: true
---
# Audit sweep: close a findings list, chunk by chunk

## Work mode (read first)

This recipe's default work mode: part-by-part. One concern per part; commit-each only as the user's own yes.

Call the `memory_mode` tool (get) once, before anything else. Act only on a mode the user set: its answer says "set by you". A mode it says is "from your prompt" was only noticed in a prompt: it is a suggestion, offer it in one line and do not act on it. A mode it says was "set by the agent" counts only if it holds you back more (plan-only, read-only, guided, part-by-part, step-through); anything else from the tool is a suggestion too. If the tool is missing, run on the default above and say so.

The stricter mode wins (strictest first: read-only > guided > plan-only > step-through > part-by-part, loop and parallel (equal) > nonstop; commit-each and ship hold nothing back). The default never loosens a mode the user set, and a mode the user set never loosens the default.

Your reply's first line states the active mode and where it came from, for example: `Mode: read-only (from the preset default)`.

One-word override: when the arguments start with `mode:<name>` and <name> is one of plan-only, read-only, guided, part-by-part, step-through, apply that mode to this run only, never looser than the above. Never commit-each, ship or nonstop: those say the user asked to commit, push or never wait, and an argument can't say that for them. It is not saved, so it ends with the run.

No mode grants permission to commit, push, deploy, delete or spend: name each such action and follow the usual rules.

List: $ARGUMENTS

**Use when** a list already exists: a security audit, a code review, a lint or dependency backlog, post-merge cleanup.
**Not when** the list still has to be produced. Review first, then sweep.

## Phases

| # | Phase | Do | Gate to pass |
|---|---|---|---|
| 1 | Load the list | Put every finding in one ledger (id, severity, file, status, evidence) or adopt the existing file. Check each finding is still real against the current code | Stale findings are marked, not silently removed |
| 2 | Order and chunk | Severity first. Group findings that share a root cause or a file. Refactors that are not fixes are **deferred by design** and listed as such | The order and the deferrals are printed, then the work starts |
| 3 | Per chunk: plan | Three lines: what changes, what could break, how it is checked | The three lines are printed |
| 4 | Per chunk: fix | Make the smallest change that closes the finding, one concern only; add a regression check where feasible | The check passes |
| 5 | Per chunk: review | Read the chunk diff cold, fix what you find, read again. For a guard, remove or break it once and watch a check fail | No finding at medium severity or above |
| 6 | Per chunk: record | Update the ledger and the progress file; commit only if you asked for commits | Ledger row closed with evidence |
| 7 | Final verify | Run the whole project's checks once; re-run the original audit tool if there was one | No regression |
| 8 | Close | Hand over a done / deferred / declined table and make sure the progress file matches it | The table is handed over |

Phases 3 to 6 repeat for each chunk, without a pause between chunks, until no row is open. Nothing here waits for you: each choice is made, noted in the ledger and listed at the end.

## Variant: wave audit for "make this project production-grade"

With no list yet and the whole project in scope, run waves. Each wave is a review that produces findings, then this sweep to close them, then a short notes update before the next wave.

1. Foundation: docs, baseline commands, what runs and how
2. Verification and security: make the checks runnable first, then trust boundaries and auth
3. API contracts and data integrity: callers, serialisers, pagination, business rules
4. Performance: payloads, duplicate fetches, N+1 queries, repeated work
5. Dead code and docs drift: remove only after proof of non-use
6. UX and end-to-end: real workflows, once correctness is stable

Do not optimise a path whose contract or permissions are still wrong, and do not call browser validation complete while runtime health is broken.

## Rules

- One concern per chunk (and per commit, when you asked for commits), so one fix can be reverted without losing another.
- "Add X to the backlog" means append a row. It never means implement X.
- A finding that needs a design decision is deferred with a recommended option, never settled silently.
- Never weaken a check to close a finding.
- Commit only when asked, staging files by name. When the work ships, print the push command for the user; never push.

## Defaults

- A finding needs a design or product decision: mark it deferred with the options and your pick, and take the next one.
- Fixing it needs a public API, schema or config change: take the backward-compatible change if there is one, else defer it.
- Closing it would mean removing a check or a permission: decline it with that reason.

## Done means

Every row is fixed, deferred or declined with a reason, the progress file says so, and the final check passed. Hand any lesson worth keeping to wrap-up.
