---
name: refactor-patterns
description: "Use when you are cleaning up code without changing what it does: how to split, extract, rename or move it safely, and when to stop a refactor or rewrite instead."
---

# Refactoring moves

One move per step. If behaviour changes, it is a feature or a fix and gets its own change. Commit only when the user asks.

Before you start, have the user save or commit work already in the tree. Run the whole test suite and write down anything already failing. After each move run the whole suite again, not only the nearby tests: green, keep a patch or copy as the return point; newly red, undo only that move's own edits.

## Extract a function

- **Fits:** a block does one thing you can name.
- **How:** list what it reads (parameters) and what it produces (return value), then replace the block with a call.
- **Mistake:** ending with around eight parameters. The cut is wrong: group the state into a type or module, or rework the data flow.

## Inline a function

- **Fits:** it only forwards, or its name says less than its body, and callers are few.
- **How:** replace each call with the body, then delete it.
- **Mistake:** inlining something with many callers, which creates copies.

## Rename

- **Fits:** the name misleads, is ambiguous or breaks the project's convention.
- **How:** use the language-aware rename, which respects scope; then update comments, docs and messages. A rename across many files is its own step.
- **Mistake:** renaming a public symbol with no deprecation period. Outside callers break and your tests stay green.

## Move to another module

- **Fits:** code sits in the wrong layer or domain.
- **How:** move it, update imports, check for new import cycles.
- **Mistake:** moving one side of an existing cycle and leaving the cycle. Break it.

## Split a class

- **Fits:** one class does several jobs, each using its own group of fields.
- **How:** make a new class for one job, move its fields and then its methods one at a time, and have the old class delegate until callers move.
- **Mistake:** splitting by size, so the two halves keep reaching into each other's data.

## Replace a type switch with polymorphism

- **Fits:** the same discriminator is branched on in about three places or has about five cases.
- **How:** one interface with a method per behaviour, one implementation per case.
- **Mistake:** doing it to a single switch with two or three cases. Leave that alone.

## Consolidate duplicates

- **Fits:** blocks that differ only slightly.
- **How:** name the common part and the points of variation, extract, pass the variation in.
- **Mistake:** merging blocks that differ in roughly 40 percent or more. The shared function fills with flags; duplication is cheaper.

## Refactor or rewrite

| | Refactor | Rewrite |
|---|---|---|
| Changes | structure | structure and behaviour |
| Size of step | small | a large replacement |
| Tests | stay green | rewritten or dropped |
| Going back | any step | hard |
| Feature work | continues beside it | waits on the module |

Wanting to delete a file and write it again means rewrite: justify and plan it as one. It can still go in slices, with the new path beside the old and callers migrated one at a time.

## Before the first move

- Show that the tests would notice a change: on a copy, break one line the move will touch, see a test go red, then restore it. If none does, first pin what the code does today, odd behaviour included.
- Write the boundary down: files, target shape, what stays.

## Stop signs

- The goal is met: the change you wanted to make is now easy.
- The next gain is small beside those already made.
- You are fighting the framework's conventions.
- A test that seems unrelated newly fails: undo the last move's own edits.
- About two hours without a green return point: stop and cut smaller. Save a copy of the current work and ask before discarding any of it.

## Warning signs

- A test must be edited to pass. Either behaviour changed or the test was tied to internals; fix such a test as a separate change, then retry.
- A bug found on the way gets fixed in the same diff. Note it and fix it separately.
- Deliberately exact values (odd constants, specific timeouts, literal strings) get tidied into uniform ones.
- Step notes or commit messages say "cleanup" instead of naming the move and what moved.
