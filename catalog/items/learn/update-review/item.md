---
name: update-review
description: "Use when installed catalog skills or files have a newer release and your own edits must survive. Shows who changed what in a three-way view and applies only what you pick."
---

# Update review

Bring installed catalog items up to a newer release without losing local edits. Show who changed what, then change only what the user picks.

## When to use

- A new release is out and installed items should be updated.
- An installed item was edited by hand and the user asks whether an update will overwrite it.
- An item was renamed, deprecated, superseded or retired.

## Not for

- Writing a new skill.
- Repairing a skill that does not work.
- Installing a pack from somewhere else.

## Steps

1. Find the installed items in every place the host loads from, project and global. Report them separately: a project copy can shadow a global one of the same name. An item the catalog placed carries a marker in its metadata (item id and version) and sometimes a recorded hash. A file with no marker is the user's own: list it and leave it.
2. If the installer offers an update preview or dry run, use it and do not build a second mechanism. Run previews only. Print any command that writes, for the user to type.
3. Get three versions of each item: the base (the release that was installed), the copy on disk, and the new release. If the base cannot be obtained, say so and treat every difference as a possible local edit.
4. Classify by content or recorded hash, never by dates.

| Copy vs base | New vs base | Verdict |
|---|---|---|
| same | same | unchanged |
| same | differs | upstream only: safe to update |
| differs | same | local only: keep the copy |
| differs | differs, copy equals new | already current |
| differs | differs otherwise | both: decide change by change |

5. Show the view: per file and per change, who changed it (user, upstream, both) and your recommendation. For "both", show all three texts. State what would be written and where.
6. Keep local edits as an overlay: a short readable list of what was changed and why, applied on top of the new release. Show the merged result before writing. Report an overlay entry whose target text is gone. A file that keeps a local edit keeps its catalog marker. The marker's version names the release the text came from (after an overlay, the new one) and is never raised by hand.
7. Read the release's rename and state notes.

| State | Tell the user |
|---|---|
| renamed | old and new name; move a local edit only after a yes |
| deprecated | still works; name the replacement if there is one |
| superseded | a replacement is named; offer it |
| retired | the catalog holds only the reason; keep the copy or remove it |

For a deprecated stable item, the catalog waits at least two minor releases and 90 days before retiring it (one release for experimental). Say how much is left when the dates are shown.

8. Apply only the picked changes, with the installer that placed the items. Back up each file first, then print the command for the user to type. A hand merge is written only after the user picked it. A newly added item adds its description to every session, so name it first.
9. Verify: list the items again, check marker and version, run the host's lint on merged files with a strict front matter parser, and find each overlay entry in the result. A changed skill may load only in the next session; to use it now, read its file.
10. Record one line per decision: item, verdict (took, kept, merged, removed, postponed), reason, date.

## Stops

- Before any write: the user picks what to apply.
- Before removing a retired item: list it and wait for a yes.
- A name clash with a file the catalog did not place is blocked: show both paths and let the user rename or merge.
- A force option replaces work the installer does not own. Use it only after reading the file, on an explicit yes, with a backup.

## Done means

- Every installed item has a verdict, including the untouched ones.
- Each applied change is verified on disk and each backup path is named.
- No local edit was lost; unapplied overlay entries are listed.

## Failure modes

- Only one folder was searched, so "nothing to update" is wrong.
- A whole pack is updated when one item was asked about.
- A hand merge drops a rule: compare the result with all three versions.
