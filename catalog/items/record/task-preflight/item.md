---
name: task-preflight
description: "Use when about to write code, copy or a design in a project that says what to read first, or work keeps ignoring its rules. A pre-work checklist: open the required files and corrections, then produce."
---
# Task preflight

A rule written as prose gets skipped under time pressure. Run it as a checklist and show the result. The usual miss is working from memory of a file that should have been opened.

## When to use

- You are about to write code, copy, data or a design in a project that says what to read first.
- A session starts and the first request is a real deliverable.
- Output came back ignoring a project rule that was already written down.

Skip it for a one-line factual answer.

## Not for

- Setting up the assistant for a project over several sessions: use onboard.
- A recap of where work stands: use bearings.
- Writing the rules file itself: use instruction-file.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | light |
| scope | one task, before anything is produced |
| roles | none |
| gate | stop and ask when any check is unclear |
| isolation | none |

1. Open the project's map or instruction file now, even if you have seen it.
2. Match the task to a row of its task-to-file table. No matching row is a finding: say so, and propose one.
3. Open every file that row lists, not the two that sound relevant. If a listed path is gone, report it instead of guessing its content.
4. Check corrections that override those files: an override table, a lessons file, saved memory. A correction beats the older text it corrects.
5. Decide who does the work (you, a specialist helper, parallel helpers) before producing, not after a draft exists.
6. Show the self-check:

```text
Task type: <row, or none>
Read: <files opened now>
Corrections checked: <where, and what applies>
Route: <who does it>
Open-ended creative work: options offered and one picked? <yes, no, not creative>
How the result will be checked: <command or rule>
To update afterwards: <changelog, index, none>
```

7. Then produce.

When there is no table, offer to start one in the instruction file:

```text
| Task | Read first | Check with |
|---|---|---|
| <kind of task> | <paths> | <command or rule> |
```

When the user corrects you, put the correction in a version-controlled file and point to it from the table. Notes kept only in an ignored folder can vanish when the project is moved or cloned.

If a documented command fails, check the interpreter name and the console encoding for this machine, then propose the fix to the document.

## Stops

- A line of the self-check has no honest answer: ask before producing.
- A correction and a project file disagree and neither is clearly newer: ask.

## Done means

- The self-check was shown before the first deliverable.
- Each file named under Read was opened in this session.
- A missing row, dead path or failing command was reported.
- New corrections are handed to wrap-up.

## Failure modes

- The check ticked from memory after a compaction or a long gap: open the files again.
- Only the instruction file read, and the files it points to left closed.
