---
name: review-registry
description: "Use when a product is reviewed slice by slice over several sessions. A durable ledger of status, findings, commits and what was actually verified."
---

# Review registry

A record of review slices (a page, feature, module or flow reviewed as one unit), so the next session knows what was covered, what was found, what was fixed and what is proven.

## Fill in

Keep one file in the repository; search for an existing one before creating it.

- {last updated pin}: date and HEAD hash.
- {slice}: name and boundary in one line, with files or routes.
- {wave}: review round or batch.
- {status}: Pending (listed, not started), In progress (being read and run), Findings ready (reported, awaiting a decision), Fixing (approved items being changed), Verified (checks that ran confirm the fixes), Deferred (put off, with reason and what unblocks it), Completed (nothing left to do, including nothing serious found).
- {findings by root cause}: causes with severity and file and line. Ten symptoms of one cause are one entry.
- {fixes}: what was changed.
- {commit ids}: hash and subject, one repository per entry. The subject still finds the commit after a history rewrite.
- {verification commands and results}: what ran and what it said.
- {remaining risks}: what is open, unchecked or not looked at.

## Skeleton

```markdown
# Review registry
Last updated: {last updated pin}

| Slice | Wave | Status |
|---|---|---|

## {slice}
Wave: {wave}
Status: {status}
Findings by root cause: {findings by root cause}
Fixes: {fixes}
Commits: {commit ids}
Verification (run by agent / confirmed by user / not run):
{verification commands and results}
Remaining risks and not looked at: {remaining risks}

Rules:
- Verified only if the checks ran; name each with its result.
- Browser or manual checks say who saw them.
- Corrections are appended with a date. Nothing is deleted.
```

Read the file when a session starts and pick the next slice from it. Update a block the moment its status changes, not at the end. A slice in Findings ready is not fixed, and code that was only read is not Verified.
