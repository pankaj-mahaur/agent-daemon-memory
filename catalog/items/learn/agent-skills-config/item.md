---
name: agent-skills-config
description: "Use when a repository needs its issue tracker, triage labels and domain-docs layout written down once, so that later issue and diagnosis recipes stop asking or guessing."
---
# Agent skills config

One-time setup, run when you type it. It writes a short block into the project's instruction file and three small documents under `docs/tracking/`.

## When to use

- A repository is being set up for issue writing, triage, specs or diagnosis.
- An agent keeps asking where issues live, creates duplicate labels, or cannot find the glossary or decision records.
- The team changes its issue tracker.

## Not for

- Writing the whole instruction file or onboarding a repository.
- Filing or triaging issues.
- Writing glossary entries or decision records.

## Steps

1. Collect evidence before any question: where the remote is hosted, which instruction files exist and what they already say about issues, any issues kept as files, any glossary and decision records (at the root and inside packages), and an earlier `docs/tracking/`.
2. Fill in a proposal sheet from that evidence, one row per setting, each marked `found` (with the file or command that shows it) or `guess`.

   | Setting | What goes in the row |
   |---|---|
   | where issues live | the remote's host and its command-line tool, Markdown files in the repository, or a tool the user describes |
   | label for each stage | the existing label that fits, or a new name |
   | project words and decisions | the real paths; with several separate areas, one index that lists the paths per area |

3. Show the sheet and say in a sentence what each setting changes for later recipes. Then settle the `guess` rows with the user, starting with where issues live, because the labels depend on it.
4. For the label rows, list what the tracker already has, then cover each stage an issue can be in:

   | Who moves next | Proposed label |
   |---|---|
   | a maintainer, to judge it | unreviewed |
   | whoever reported it, with an answer | awaiting-reply |
   | whoever picks it up: it is specified | agent-task |
   | nobody: it will not be done | declined |

   Add one marker, `human-task`, for specified work that an agent should not take.
5. Turn the settled sheet into drafts using `references/tracker.md` and `references/labels-and-domain.md`.
6. Show the drafts of the block and the three documents, apply the user's edits, then write.
7. Block placement: edit the instruction file that exists. If there are two, use the one your host reads, or ask. If there is none, ask which to create. An existing block of this kind is updated in place, without touching the text around it.

   ```text
   ## Issues and docs
   - Tracker: <where issues live>. See docs/tracking/tracker.md
   - Labels: <the strings in use>. See docs/tracking/labels.md
   - Words and decisions: <paths or index>. See docs/tracking/domain-docs.md
   ```

8. Say which of your recipes read these files, that they can be edited by hand, and that a rerun is only for switching tracker or starting over.

## Stops

- No draft shown yet: write nothing.
- A `guess` row is unsettled: do not write it as fact.
- Creating labels in the tracker is a separate action: ask for it by name.
- Do not create empty glossary or decision folders. They appear when there is something to put in them.

## Done means

- The instruction file holds exactly one "Issues and docs" block and its three links open.
- Every stage and the marker have a label, and no new label duplicates an existing one.
- Check: search the instruction files for the heading and count one match.

## Failure modes

- Questions about things the repository already answers, or in terms the user does not know.
- A second instruction file created beside the first.
- Commands copied from the template for a tool version that differs: check its help.
