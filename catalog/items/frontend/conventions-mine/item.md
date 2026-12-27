---
name: conventions-mine
description: "Use when new UI code does not look like the rest of the app, or written frontend rules are missing or stale: reads existing components, styles and past corrections and proposes sourced rules."
---
# Mine a repo's UI conventions

## When to use

UI work is about to start in a repository that has no context card or conventions document, or the written one is clearly behind the code.

## Not for

- Learning how a whole codebase works.
- Importing a design system bundle once.
- Lessons from the session that is just ending.

## Steps

Explore, present, confirm, then write.

1. Read the manifest and lock file: framework, styling approach, versions.
2. Find the token file, global style entry, theme configuration and breakpoints. Look where the styling approach puts them: utility CSS theme blocks and plugins, component library config and local overrides, root variables and theme files, mobile theme objects and platform files, or server template partials.
3. Find component folders (primitives and features apart), preview tooling, dev and test commands, lint and format rules, and existing design docs and agent instruction files.
4. Read recent commits that touch UI, any review comments you can reach, and stored corrections in project memory (read only). Say how far back you read.
5. Fill a context card with at least: stack and versions; token file; style entry; breakpoints; component folders; preview, test and lint commands; design docs. Propose where it should live, next to the project's existing docs or instruction files. Every value names its source file. What you cannot find is "unknown", never a guess. Where code and docs disagree, show both.
6. Present the findings in short sections. Ask only about real decisions, one at a time, each with a proposed default.
7. Draft rules. One qualifies only if all of these hold:
   - seen at least twice, or stated in a doc or correction;
   - can be phrased as do or do not;
   - breaking it has a consequence you can name;
   - not already written somewhere, including in other words.
   State principles; leave long code out.
8. Give each candidate a verdict with its target file and draft text: add to a doc, revise it, new document, already covered, or too specific.
9. Offer the card and the draft as a proposal. Use the project's review or wrap-up queue if it has one; otherwise show the diff and wait. If an existing design-system skill covers most of the same ground, propose an update to it rather than a second one.

## Stops

- Two token sources conflict, or two styling systems are in use: ask which leads.
- No UI code in the repository: say so and write nothing.

## Done means

Every card field has a sourced value or "unknown", every rule has its evidence, and nothing lasting changed before the user accepted it. If an instruction file is edited, only the named section changed.

## Failure modes

- A guessed value in the card, which later work trusts.
- A documented rule copied although the code stopped following it.
- A one-off choice promoted to a rule.
