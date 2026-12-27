---
name: correctness
description: "Use when reviewing code to see whether it computes the right thing: off-by-one mistakes, empty inputs, failure paths. A lens card with what to trace, what counts as evidence and how to rank."
---
# Correctness lens

One question: what input or state makes this produce a wrong result? Report only; do not edit.

## Set up the read

- Start from what the change should do (the task's done condition). Set aside any explanation of why it is right that came with it.
- Read past the hunks: the whole function, its callers, the types and neighbouring code that does the same job. A step the neighbours have and this lacks is a finding.

## Inputs to trace

Push concrete values through the code:

- empty, null or missing; zero; negative; exactly one; very large
- the value on each side of a boundary
- duplicates, out of order, non-ASCII or oddly formatted text
- the second call, a retry, two callers at once

## Logic

- off-by-one, inclusive against exclusive bounds
- inverted or incomplete conditions, operator precedence
- an unhandled branch or a newly added enum value
- swapped arguments of the same type
- time zones, units, money in floats, integer division
- truthiness that treats 0 or an empty string as absent
- shared data mutated in place, a stale captured value

## Failure paths

- errors swallowed, or logged with no context
- a missing await
- a partial write with no rollback
- no timeout; a resource not released on the error path
- a response or redirect with no return after it

## Contracts

- return shape or meaning changed under existing callers
- cache keys that miss a new input; missing invalidation
- a migration that fails on rows already there

## Skip

Naming, formatting, preferred patterns, rewrites of working code and anything a linter reports. Security, performance and test quality are separate lenses.

## Evidence

A finding names the input or state and the wrong result that follows. Without both it is a question; list it as one. Run tests or the type check when you can and say what ran. A passing test says nothing about a path it never reaches.

## Rank

| Severity | Meaning |
|---|---|
| critical | data loss, or the main path is broken |
| high | wrong result in a realistic case |
| medium | wrong in an edge case, or a trap for the next change |
| low | small clarity problem that could mislead |

## Output

Most severe first:

```text
severity | file:line | defect in one sentence | failing scenario | suggested fix
```

With no findings, list the inputs you traced and what you did not cover. For a change too large to read fully, say which parts you skipped.
