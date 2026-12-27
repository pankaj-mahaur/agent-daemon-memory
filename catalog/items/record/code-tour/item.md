---
name: code-tour
description: "Use when a newcomer, reviewer or debugger needs a guided, reusable walk through code: ordered steps anchored to verified files and lines, as a tour file or Markdown."
argument-hint: "[reader or question] [quick] [markdown]"
---
# Code tour

An ordered walk through real files and lines, written for one reader. Only the tour is written; source stays untouched.

## When to use

- Ramping up a newcomer, leading a reviewer through a change, showing a failure path or trust boundaries.
- A guided order serves better than a summary, and someone will reuse it.

## Not for

- A one-off explanation that fits in the reply.
- Prose documentation, onboarding a whole repository, or a quick look before an edit.
- Changing or refactoring code.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | quick, or by reader |
| scope | one repository, or the packages the question touches |
| roles | none |
| gate | plan for reader and step count |
| isolation | none |

1. Read the readme, entry points, folder layout and relevant config. For a change tour, cover the changed files first. In a multi-package repository, keep to the packages that matter.
2. State the reader and depth you infer, then keep the count in that range, lower for a small repository.

   | Reader | Steps |
   |---|---|
   | quick look | 5 to 8 |
   | change review, failure, security, one feature, one bug path | 7 to 11 |
   | newcomer | 9 to 13 |
   | architecture | 14 to 18 |

3. Open every anchor before writing it: the file exists and the line is the one you mean. Take anchors from the revision the reader will open; uncommitted edits shift lines.
4. Write steps of these kinds: `file` with `line` (the default), `directory` for orientation, `selection` when one block matters, `pattern` (a regular expression, used when no `line` is set) for a file that changes often, `uri` for a linked change or doc, and text only, rarely, usually to close. The first step points at code or a folder.
5. Each description says, from the actual code: what this is, how it works, why this reader cares, and what a careful reader could still miss. One idea per step.
6. Order as a story: orientation, module map, core path, an edge case or trap, then what the reader can now do. A change tour follows the logic of the change, not the alphabet. A failure tour follows execution and marks where expected and actual part.
7. Save as `.tours/<reader>-<focus>.tour` (JSON with `title`, `steps`, optional `description` and `ref`). Line and column numbers in it are 1-based. Set `ref` to the branch, tag or commit you read. A reader without the tour extension gets Markdown: numbered headings, each with path and line, then the same description.
8. Validate, read-only, with the script in `references/tour-check.md`.

## Stops

- The question or reader cannot be inferred and the choice would change the whole tour: ask.
- You have not opened a file: it gets no step.
- A secret or private data sits at an anchor: describe the code, never copy the value.
- A tour file of the same name exists: read it first and ask before replacing it.

## Done means

- The JSON parses, every path, line, selection and pattern resolves, and the first step is anchored. A Markdown tour has each path and line rechecked by hand.
- You report what was checked and what was not.
- Lessons about the repository are offered at wrap-up.

## Failure modes

- A file listing with a sentence per file.
- Descriptions that would fit any repository.
- Line numbers guessed from search results, or left to rot: pin `ref` or use patterns, and run the check again before reuse.
