---
name: audit-sweep
description: "Use for fixing all audit, review, pen test, lint run or dependency backlog findings: highest severity first, one concern per commit, each fixed, deferred or declined in a progress file. Typed only."
argument-hint: "[findings list or file]"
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

## When to use

Use when the findings are already written down: from a code review, a security audit, a backlog of lint or dependency items, or cleanup after a merge.

## Not for

- A list nobody has produced yet. Do the review, then sweep.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | every finding on the list, in chunks of entries with one cause or one file, one concern per commit; no cap on findings or chunks is set |
| scope | the findings list or file you give; for an entire project with no list, waves over the project |
| roles | none |
| gate | plan: you approve the order and what is put off; part: your go-ahead on each chunk plan, except on a non-stop run you asked for; per-action: commits only on request, and the push command is printed, never run |
| isolation | none |

### Phases

| # | Phase | Do | Gate to pass |
|---|---|---|---|
| 1 | Load the list | Keep one ledger with id, severity, file, status and evidence per finding, or take over the one already there. Test each entry against today's code | Outdated entries carry a mark; none vanishes quietly |
| 2 | Order and chunk | Highest severity leads. Entries with one cause or one file form a chunk. A refactor that fixes nothing is **deferred by design** and shown that way | **You approve** the sequence and what is put off |
| 3 | Per chunk: plan | In three lines, give the edit, the breakage risk and the check | Your go-ahead, except on a non-stop run you asked for |
| 4 | Per chunk: fix | Close the finding with the least change, keeping to one concern, and add a regression check if practical | Check is green |
| 5 | Per chunk: review | Read the diff as a stranger would, correct it, then reread. For a guard, try it on a disposable copy, never live: save the original, take the protection out of that copy, see a check go red, restore it and see it pass | Nothing at medium or higher |
| 6 | Per chunk: record | Write the result into ledger and progress file, and propose a commit point | Row closed, with proof |
| 7 | Final verify | One run of all project checks, plus the first audit tool again where one exists | Nothing regressed |
| 8 | Close | Present a table of done, deferred and declined that agrees with the progress file | Table delivered |

For every chunk, go through phases 3 to 6. A non-stop run takes one chunk at a time and ends when no row of the agreed severity is open.

### Variant: wave audit for "make this project production-grade"

When the scope is the entire project and there is no list, go in waves. A wave reviews, records findings, runs this sweep on them and adds short notes before the next begins.

1. Groundwork: the docs, the basic commands, and which things run and in what way
2. Checks and safety: first get verification running, then look at auth and trust boundaries
3. Contracts and data: API callers, serialisers, paging and business rules
4. Speed: payload size, repeated fetches, N+1 queries and redundant work
5. Stale docs and unused code: delete only once non-use is proven
6. User journeys: real end-to-end workflows after correctness settles

Hold off on optimising any path whose permissions or contract remain wrong. While runtime health is broken, never report browser validation as finished.

### Rules

- Keep one concern to a commit, so that reverting a fix costs no other.
- A request to "add X to the backlog" asks for a new row only, not for X to be built.
- Escalate any finding that turns on a design choice; no guessing.
- No check gets weakened to make a finding go away.
- Commits happen only on request, with files staged by name. After shipping, print the push command for the user; never push.

## Stops

Stop and ask the user when:

- A product or design decision is needed.
- The fix would alter a schema, config or public API.
- The only way to close it takes out a permission or a check.

## Done means

Each row ends fixed, declined or deferred with its reason, the progress file agrees, and the last full check passed. Pass lessons worth saving to wrap-up.

## Failure modes

- Fixing a finding that the current code no longer has.
- A ledger and a progress file that disagree, so the next session redoes or skips work.
- Calling the sweep done while rows are still open.
