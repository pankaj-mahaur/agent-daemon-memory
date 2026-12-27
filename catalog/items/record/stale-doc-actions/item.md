---
name: stale-doc-actions
description: "Use when a documented statement is no longer true and you must choose: modify, supersede, merge, archive, mark done or mark retired. Gives the choice and how to verify it."
---
# Stale statement actions

Read when: you know a document says something that is no longer true and need to decide what to do with it without losing history.

## List before editing

For each statement write: file and line, what it says, what is true now, the action. Edit nothing until the list exists. Confirm "what is true now" from the running code, config or a decision on record. A plan to change something is not yet a fact.

## Pick one action

Take the first row that fits.

| Situation | Action |
|---|---|
| A dated record: log, changelog, past decision | leave it; it was true then |
| A pending or next item that is finished | mark done, with date and reference, or drop it from the live list |
| A service, tool or feature no longer in use, the text presents it as live | mark retired: give the date and say how it could be brought back |
| An audit or plan item that will not be done as written | mark accepted, will not fix or deferred, with the decision behind it |
| Two documents cover one topic | merge: move what is unique into one home, reduce the other to a pointer |
| A whole document is outdated but still linked or read | supersede |
| Nothing in it is true and nothing links to it | archive; delete only on an explicit yes from the user |
| One value or rule changed | modify it where it stands |

## Carry it out

- Supersede: a banner at the top says partly or fully superseded, the date, what changed and the path of the current document. Then fix the most misleading lines too, because readers arrive mid-page from search.
- Archive: search for links to the file first, repair them in the same change, and record where it went. A move breaks links that no tool warns about.
- Many stale lines across an overview: add one dated section on the current state and correct only the lines that would mislead.
- Edit in place, never as a second-version copy. Write absolute dates, not "last week". Fix generated files at their source and rebuild. Leave vendored copies alone. Name secret keys, never their values.

## Follow the knock-on effects

A retired part often leaves something behind: a certificate that will now lapse, a scheduled job that calls it, a script that relies on a renamed path. Write each down with who has to act on it.

## Verify

1. Re-read each changed section whole, not only the diff.
2. Search again for every old value, by exact text and by wording, since the same fact is often phrased twice. Hits may remain only in dated records and under superseded banners.
3. Check that the same number or status now agrees everywhere it appears.
4. Open the target of each link you touched.
5. Update "last updated" lines on edited pages.

Report per file what was done, which documents were superseded, archived or deleted, and what waits on the user. A reader who has only the files should be able to say what is true, what is done and what is pending.

## Traps

- Fixing the file in front of you while three others state the same fact.
- Overwriting a value inside a history entry, which erases when it changed.
- A superseded banner with no pointer to the replacement.
