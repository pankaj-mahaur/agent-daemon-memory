---
name: write-release-notes
description: "Use when a new release needs notes: what is new in one version, written for users instead of a raw commit dump. Pins the commit range, credits verified people and never publishes."
argument-hint: "[version]"
---
# Write release notes

Notes for one version, written from a change list for a pinned range. You draft; the user publishes.

## When to use

- The user asks for the notes or changelog section of one version.
- The user asks who to thank in a release.

## Not for

- Keeping the Unreleased list between releases.
- Tagging, bumping or publishing.
- Making a release video.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | full |
| scope | release tag before this version, or the whole history, to one commit id |
| roles | none |
| gate | plan on the range; per-action for writing the file |
| isolation | none |

1. Fetch full history and tags. A shallow clone gives a wrong range.
2. Pin the range: base is the published release tag before this version. Target is the commit of this version's tag if it is already tagged, else one commit id on the release branch (often {default branch}). A first release has no base: use the whole history and say so. Write the ids down. Newer commits mean refreshing the change list and the notes.
3. Build the change list before any prose: every commit including side branches, merged change requests, the issues they close and who reported them, authors and co-authors. Page through long results. If a lookup fails, rerun it; never continue on a partial list. Keep that list apart from the notes, internal work included.
4. Drop what no longer ships: reverts and undone work. Read commit bodies, where breaking footers hide. Inspect unclear diffs, unusual merges and backports, and say what stays unresolved.
5. Check every line against the diff, not a commit subject or request title. A line with no commit behind it goes. If a change was only tested against a mock or simulated dependency, say so in the draft.
6. Draft only the newest version section, under its existing heading if there is one. Leave older sections as they are.

| File | Read when: |
|---|---|
| references/notes-format.md | you group changes or assign credit |

7. Suggest a version and do not apply it: a breaking change means major, a feature minor, only fixes patch. Before 1.0, follow the project's own rule. Say so if the chosen number disagrees.
8. Check how releases are made. A release bot may publish from its own request body or overwrite hand edits.
9. Show the draft and the uncertainties. After the user approves it, save it, then print the publish command for them to run.

## Stops

- The base tag or target cannot be established.
- Part of the change list cannot be fetched.
- Publishing, tagging, pushing or merging: leave it to the user. Do not retag or republish to fix wording.

## Done means

- The target commit id is recorded, with the base id or a note that this is the first release.
- Each line traces to a commit and a diff you checked; simulated-only checks are labelled.
- Each breaking change has a migration step.
- Lessons worth keeping were offered at wrap-up.

## Failure modes

- An auto-generated draft trusted in place of the change list.
- A range ending at a branch name that moves while you write.
- The whole change list pasted into public notes.
- A guessed handle, or the person who merged thanked in place of the contributor.
