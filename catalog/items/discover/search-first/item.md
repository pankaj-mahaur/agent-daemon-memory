---
name: search-first
description: "Use when about to hand-roll a parser, widget, wrapper or integration. Looks for an existing library or package first, so you do not reinvent the wheel, then adopts, extends or builds."
argument-hint: "[what you need]"
---
# Search first

Find out whether it already exists before writing it, then decide and say why.

## When to use

- About to write a utility, abstraction or client wrapper.
- Adding a dependency or connecting an outside service.
- A feature others have very likely solved, or a named component a catalog may hold.

## Not for

- A trivial line or two.
- Judging a whole repository for adoption.
- Researching a platform or database choice; use <<item:deep-sweep>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | light |
| scope | task |
| roles | none |
| gate | decision |
| isolation | none |

1. State the behaviour needed, the language and framework, and the constraints (licence, size, runtime). Set the oldest acceptable release and the advisory limit before you see candidates.
2. Quick pass, about ten minutes, in this order: the repository's modules and tests; installed tools, plugins and skills; the package registry; public code for a maintained implementation or template.
3. For a non-trivial need, take up to an hour: give one read-only worker the need, constraints and places to search, and ask for a comparison.
4. If your team or tools keep a catalog of ready pieces, search it too, by what the piece should do. When that search fails or looks out of date, say so. Reuse one whole piece under its own name before stitching fragments together.
5. Before any candidate is installed or run, check its security advisories against your limit and drop those over it. Then try the best of the rest against the project.
6. Judge each against your constraints and three questions: does it do the job you stated, is someone likely to keep fixing it, and what does it bring with it?
7. Name what the best candidate still cannot do, and compare the cost of covering that with the cost of writing the whole thing. Where covering is cheaper, keep your additions in your own code and the package unpatched. Where writing is cheaper, write it and borrow the ideas. Add several small packages only when each earns its place.
8. Report five lines: need, where searched, best candidate with its gap, recommendation, reason. Wait for the user's choice, then implement that.

## Stops

- Adding a dependency or downloading anything: get a yes first.
- A real gap in a catalog: say so before writing your own.
- A search tool failed: report "not searched", not "nothing exists".

## Done means

- The five-line report is given, and the user has chosen, before any new code.
- Any lesson worth keeping was offered at wrap-up.

## Failure modes

- A candidate is judged from its front page, and the one behaviour that matters is never run.
- The licence is read only after the code already depends on the package.
- A package is named from memory and nobody confirms it still exists.
