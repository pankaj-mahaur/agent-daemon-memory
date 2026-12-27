---
name: skill-estate-consolidation
description: "Use when many agent skills overlap, copies across folders or agents have drifted, or you want to merge or deduplicate them without losing rules, or check what a merged skill dropped."
---
# Skill estate consolidation

Read when: skills have piled up across agents and projects and you want fewer of them with every rule kept.

Stay read-only until the plan is approved.

## 1. Survey

- Scan every place an agent reads skills from: user, shared and project folders, folders below a project root, worktrees, plugin locations. A one-level scan misses whole sets. Check each agent's documentation for what it reads.
- Keep vendor packs apart. Identify them by lock file, else by header or licence file, and mark a guessed maker as a guess.
- Hash each skill file and each skill folder. Label pairs `=` (same hash), `~` (about 90 percent or more of lines shared) or `!` (different). Links to one folder are one copy.
- Compare bodies, not names. Unrelated skills can share a name, and a global one may then shadow the project one.

Find out why near copies differ before picking one: a word swap to port a folder to another agent (it can break paths and prose), a worktree frozen on an old version, an edit on one side only, a port that dropped reference files. Check that every file a skill points to exists. Short pointer stubs differ on purpose.

## 2. Judge and cluster

Check each description (words a user would say, not a summary of the steps), scope (generic, tool-bound, project-bound) and quality (solid; thin, with no examples or stop rules; over-claiming).

Cluster by job. Read every member in full, including ones nobody nominated: the most tested one is often left out. Record each cluster in [the worksheet](references/cluster-worksheet.md).

Give each skill one verdict:

| Verdict | Meaning |
|---|---|
| KEEP | unchanged |
| MERGE INTO | name the base |
| GENERALISE | remove small local details, move to user level |
| SPLIT | shared method at user level; a project add-on of about 15 to 40 lines with commands, facts and traps, opening with what it builds on |
| USER-INVOKED ONLY | stays, never triggers itself |
| RETIRE | deprecate and move out of every scanned folder |
| KEEP PROJECT-ONLY | stays where it is |

Order the work: correctness risks first (wrong or contradicting rules, a secret or literal address, project text in a global skill), then skills that no longer trigger, then duplicates.

## 3. Merge without loss

This is where the damage happens. A merged skill can keep the skeleton and lose several short rules, or widen a narrow ban into a total one.

1. Save a dated copy of every cluster member, the base included, outside all skills folders. Open one file from it.
2. List every rule of every member, the base included, one line each ([carry-over list](references/carry-over-list.md)).
3. Write the merged text.
4. Check every listed rule against it in a [parity ledger](references/parity-ledger.md): kept, merged or dropped with a reason.

Rules that tend to vanish: reproduce before fixing; label problems that existed before; say how far the work got (local, committed, pushed, checks run on the final revision); save a checkpoint outside the repository before editing; no repeat of a paid check without a new reason; docs-only work gets document checks, not invented runtime proof.

Stack or project checklists you leave out of the general text go into project add-ons first. Retiring the project copy before that loses them.

## 4. Retire and share

- First confirm that the saved copy from section 3 exists. A skill retired with nothing to merge gets one now.
- Each retirement needs the user's OK. Log it in [the retire table](references/retire-table.md).
- A retired skill of your own is marked deprecated, names its replacement or says there is none, and is moved out of every scanned folder, not deleted.
- Uninstall vendor or tool-managed skills with their own installer, never by deleting folders. Clear lock or index entries for skills no longer on disk.
- Delete, the saved copy too, only a file that holds a secret or private data (rotate a leaked secret) or that you have no right to keep.
- Two agents needing one skill: keep one real file and give the others a stub of about 10 lines (name, description, "read and follow" that file). Replacing a copy with a stub needs the same saved copy and OK.

## 5. Verify

Rerun the hashes. Check that stubs resolve and that each survivor loads and triggers on phrases that used to reach its old members. Report everything not read or covered, including skipped reference files and code blocks.
