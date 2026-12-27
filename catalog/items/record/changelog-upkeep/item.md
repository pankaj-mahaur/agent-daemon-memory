---
name: changelog-upkeep
description: Use when this week's fixes or merged pull requests are missing from the changelog. Reads the diffs, logs one line per change users can see as upcoming, saves after you agree.
argument-hint: "[range start]"
---
# Changelog upkeep

The section records what the diff shows, never what was planned.

## When to use

- Merged work needs adding to Unreleased.
- The user asks what is missing from it.

## Not for

- Notes for a version that is being released.
- Cutting a release.
- Updating other docs.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | full, or glance for a few commits |
| scope | last update point to head of the main line |
| roles | none |
| gate | plan on the range; per-action for writing the file |
| isolation | none |

1. Set the range up to the head of {default branch}. For the start, take the last commit that changed the changelog file and check that it covered everything before it. If unsure, start from the last release tag; step 8 removes duplicates. State the range. If neither start exists, ask.
2. Find the commits whose message cannot become an entry (vague, merge noise, mixed work) and read their diffs.
3. Read full bodies for the rest. A breaking footer or marker is easy to miss in a list of subjects.
4. Confirm each candidate in the diff. Refuse a line for unmerged, unverified or reverted work and say why.
5. Skip what a user cannot see: refactors, tests, CI, routine docs, dependency bumps with no change in behaviour.
6. Write one line per visible change, effect first, in the reader's words.
7. File under Security, Added, Changed, Deprecated, Removed or Fixed; omit empty ones. A security fix goes only under Security. A breaking line carries its migration step.
8. Compare with what is already listed, so nothing appears twice.
9. If a next version number is already chosen, check it: breaking means major, feature minor, fix patch. Report a mismatch and leave the number.
10. Show the lines. After the user approves, add them at the top of each heading in Unreleased. Released sections stay untouched. Suggest naming the range's end commit id in the commit message.

In a monorepo, scope by package path and repeat breaking changes in the root file. If there is no changelog, offer to create one with a title and an Unreleased section.

## Stops

- Nothing visible to add: say so and stop. No filler entry.
- The range start cannot be determined.
- A change cannot be confirmed from the diff.

## Done means

- Every new line traces to merged commits you checked.
- Hand-written entries are unchanged.
- The range used is stated, and its end commit id was suggested for the commit message.
- Lessons worth keeping were offered at wrap-up.

## Failure modes

- Commit subjects copied in as entries.
- Chores listed as features.
- Entries written from the task description, not from what was merged.
- The whole file regenerated and manual edits lost.
