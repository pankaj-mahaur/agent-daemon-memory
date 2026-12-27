---
name: refresh
description: "Use when the rules file, skills or notes that guide the agent may no longer match the code: a documented command fails or a path is gone. Proposes up to 3 small edits."
argument-hint: "[revision to diff from] [lite]"
---
# Refresh

Request: $ARGUMENTS

Keep the project's own written artifacts true with small edits. Never rewrite a whole one: the hard-won caveats get lost.

## When to use

- A framework or dependency upgrade, a restructure, a new service or a swapped tool.
- A documented command failed, or a notice says an artifact or its base item is out of date.
- You ask whether the project's skills and rules still match the code.

## Not for

- Checking only the facts inside ordinary documents.
- Retiring unused items.
- Fixing one skill after a single misfire.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | project artifacts, at most 3 edits |
| scope | docs and skill files only |
| roles | none |
| gate | per-action before each edit or removal |
| isolation | none |

1. List the artifacts: project skills and add-ons, playbook docs, rule lines with a check, commands in the agent instruction file, map sections. Note each one's recorded revision and verified date.
2. Check mechanical drift by reading and searching only: paths exist; commands, including those in the agent instruction file, exist in the manifest, task file or CI config; versions and counts match; base items still exist (follow renames); env names match what the code reads; endpoints match routes; described components still exist. Do not run project scripts to test a command.
3. Unless lite, read the diff and history since the revision given, or the recorded one; with neither, since the last commit that touched the artifact. With no usable history, do only step 2 and say so. List artifacts whose area changed, even where every path still resolves: behaviour can move while anchors pass.
4. Give each artifact a verdict: fix the claim, drop it, refresh the date (still true), or retire. Retiring goes through the project's review for removals.
5. Report each stale claim as: artifact path, claim, the file that says otherwise, proposed change, how to check it.
6. Propose edits for the most used artifacts first, at most 3. Each waits for the user's yes; the original stays until then. An accepted edit bumps version and verified date, records the checked revision in the artifact's metadata and keeps the origin fields. Where a claim can be tested, add the check command, not more prose.
7. For local copies behind a newer base, list them in order for a three-way comparison (old base, new base, local). Do not merge text here.
8. If manifests changed, list new commands or conventions as candidates for later, not edits now. Report the revision checked and what was checked, changed, skipped and left.

## Stops

- More than half of an artifact's claims are stale: propose retiring it and writing a new one, as two separate reviews.
- The evidence does not show what is wrong: say so and propose nothing.
- A fix needs a source or config change: report it; this pass does not make it.

## Done means

- Every listed artifact has a verdict.
- Each proposed edit names its source of truth, with no more than 3 proposed.
- Remaining stale claims are listed.
- Any lesson worth keeping was handed to wrap-up.

## Failure modes

- A path exists, so the sentence about it is assumed right.
- A new command is invented instead of read from the manifest.
- A fact is copied from another document, which starts the next drift.
- A status marked "pending" long after the work finished is left standing.
