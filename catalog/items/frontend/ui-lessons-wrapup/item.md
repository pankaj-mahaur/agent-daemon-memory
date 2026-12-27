---
name: ui-lessons-wrapup
description: "Use when frontend or styling work is finishing and the same mistakes should not happen next time. Proposes lessons from your corrections, reverts and silent CSS failures; you accept each one."
---
# UI lessons wrap-up

## When to use

At the end of work on screens, components or styles, when something had to be corrected, was reverted, looked done and was not, or was allowed to differ from the design. The review is blameless: you record what misled the work, not who.

## Not for

- Closing the whole task (docs, commit, handoff).
- Fixing open UI bugs.
- A session with no correction, revert, quiet failure or accepted difference. Say there is nothing to keep and end.

## Steps

1. Collect events from this session only, each with its evidence:
   - a correction: the user's words, quoted;
   - a revert: a change undone or replaced, with the file;
   - a quiet failure: no error, wrong result, such as a utility class that generated no CSS, a style that lost on specificity, a handler never attached, a layout that broke only at an untried width;
   - an accepted difference: the result departs from the design or a design token and the user chose to keep it, with their words quoted.
2. Drop what has no evidence. Your own taste, a guess at what the user would prefer, and praise are not corrections.
3. Write each survivor as trigger, wrong move, right move, how to check. Generalize to the stack (for example, this CSS framework does not generate class names built from pieces), not to one button. Do not generalize past what was seen: one colour the user disliked is not a rule about colour.
4. Search the project's instruction file, rules folder, skills folder, lessons or memory store if it has one, and UI context or design notes. If an entry covers it, propose an edit to it. If one existed and was ignored, say so: it needs a better trigger or a check, not a second copy.
5. Sort each into one kind. An accepted difference is a document update, so the next session does not "fix" it.
   - **learning:** a trap with its cause and fix;
   - **rule:** must hold on every change, short enough to load always;
   - **skill:** a procedure of several steps needed again;
   - **document update:** a project fact, as a line in the existing UI context or design notes.
6. Propose at most three skills or rules per session, combined; document updates do not count. Keep the ones whose repeat would cost most; the rest become learnings or are listed as dropped.
7. Show a table: proposal, kind, evidence, where it would go, new or edit. Put each row in the file that already holds that kind. If there is none, propose one path in the table. The user accepts, edits or rejects each row.
8. Write only the accepted rows, then name the files changed.

## Stops

- Before writing anything: wait for the user's decision on each row.
- A lesson would contradict an existing rule: show both and ask which holds.
- The evidence includes a secret or personal data: leave it out of the lesson.

## Done means

Every correction, revert, quiet failure and accepted difference found is either a row the user decided on or listed as dropped with a reason. Nothing unaccepted was saved.

## Failure modes

- Recording the fix ("changed padding to 12px") in place of the trap that will recur.
- Missing quiet failures because nobody complained: check what needed a second attempt.
- Reconstructing early corrections from memory after the context was compacted. Mark them as unverified or leave them out.
