---
name: skill-stocktake
description: "Use when you want to audit installed skills and decide which are worth keeping, and which to improve, update, merge or retire. Judges each one and gives a verdict with its reason."
---
# Skill stocktake

One verdict per skill, with a reason that stands on its own.

## When to use

- A monthly review, or after installing many skills.
- The question is which skills to keep and which to drop.

## Not for

- Fixing one skill that failed.
- Only finding colliding descriptions.
- Measuring what skills cost in context.

## Steps

1. Set the scope. With a saved result, start from what changed since it or has no verdict yet, going by version history or file times, and carry the other verdicts over, except one whose reason names a skill that changed or is gone: judge that again. Without one, or when the user asks for a fresh look, judge everything. Nothing changed: say so and stop.
2. List user and project skills with name, description, modified time and use count if a log exists. Say which folders were not found.
3. Check mechanically first: unique names, links resolve, the same name in two places, installed copies match their source.
4. Write the result file now (or open the saved one), one entry per skill with the verdict empty, and fill it as you judge. A stopped run goes on at the first empty verdict. Order the list so that skills with similar trigger words sit together and read each such group in one go: overlap shows only side by side. Share a long list between workers by group, never through the middle of one.
5. Read each body in full, whoever wrote it, and ask: can you act on it, do name, trigger and body cover the same ground, does something else already do it (also instruction files and saved notes), do its names, flags and interfaces still match official documentation.
6. Give one verdict, named after what happens to the file, with a reason that names a number or another skill.

| Verdict | Give it when | The reason adds |
|---|---|---|
| keep | you would install it again today as it is | what shows it earns its place, never just "unchanged" |
| edit | the job is its own, the text is unclear, too long or out of date | where, what to do, and the source for anything out of date |
| move into another | only a part is its own, and that part fits a skill you keep | the target and the lines that move |
| take out | no part is its own, or the job is gone | the defect and what covers the need instead |

   Between two neighbours, use the test that separates them:
   - keep or edit: follow the steps on a recent request, on paper. The first step where you have to guess is the edit.
   - edit or move: strike out what the other skill already says. If what is left still has a request of its own that would call for it, edit; if it is only a step or two, move.
   - move or take out: if nothing is left after striking out, there is nothing to move.

| File | Read when: |
|---|---|
| references/verdict-reasons.md | writing or reviewing reasons |

7. Complete the JSON file in the project's data folder and print its path: run time from the real clock, scope, and per skill the path, verdict, reason and modified time.
8. Show a table. Propose at most 3 changes per run, most valuable first; the other verdicts stay in the table as candidates. Act only on what the user confirms. A move is two reviewed steps: update the target, then take out the source.

## Stops

- A skill from a plugin or vendor: report it, never change it.
- Fewer than 5 recorded uses: never choose take out for low use; new and rare skills stay.
- No use log: report use as unknown.
- A retirement rule in the project is not met: list it as a candidate only.

## Done means

- Every skill in scope has a verdict and reason, or an empty verdict that the table shows as not judged.
- The result file exists and its counts match the table.

Check: read three reasons without the skill open. If you cannot act on one, rewrite it.

## Failure modes

- Vague reasons that force the user to judge again.
- Editing an installed copy instead of its source.
- Turning a single exception into a permanent rule.
