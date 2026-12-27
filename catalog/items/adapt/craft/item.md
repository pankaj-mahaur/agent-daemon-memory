---
name: craft
description: "Use when you know what this project's agent setup needs (a rule, checklist, add-on or skill) and want it written. Takes one need or gap and writes the lightest form that fits."
---
# Craft a project rule or checklist

One need in, one proposal out, in the first form that fits.

## When to use

- A gap list says what to make, or the user states a need ("make a rule for this", "write a release checklist").
- An installed catalog item needs this project's commands and protected areas.
- A correction or procedure has come up again.

## Not for

- Finding what is missing, or pruning unused items.
- Repairing a skill that misfired in one incident.
- Writing a skill for a shared catalog.

## Steps

1. Take one need: a gap id or a stated sentence. With neither, look for gaps first.
2. Check it lasts. If it will not matter in later work, write nothing and say so.
3. Search project and user folders for the same name, triggers and headings. If triggers and main keywords overlap by about 0.70 or more, propose an edit to that item. Adding triggers, examples or traps is fine; rewriting its procedure needs the user's yes. If an uninstalled catalog item covers it, suggest adopting that. Otherwise name the closest match.
4. Go down this list and take the first form that fits. A skill needs extra justification: its description takes listing space in every session.
   - a test, lint rule or hook: print it as a setup hint only;
   - a rule line in the instruction file: at most 3 per session, from stated hard noes or two pieces of evidence;
   - a checklist or doc with an index line, both in the project's playbook or docs folder (find the existing index first): a checklist has at most 25 entries, each with a verify step;
   - an add-on to a catalog item (step 6): a doc in that same folder by default, a skill only within the listing budget (step 5);
   - a skill: only for a repeated procedure you expect again. Description starts "Use when", at most 200 characters, with "Not for X, use Y"; body at most 2 KB;
   - a project preset: an existing chain of procedures with this project's settings;
   - a memory note, when nothing above is justified.
5. Watch the listing cost: every skill description loads each session. If generated descriptions would pass 1,500 characters in total, or this is past the third new skill in a week, make a checklist and say why.
6. Default to project scope. User-wide only on request, and only if the text has no project path, command or name. A project variant of a shared item is a thin add-on of 15 to 40 lines: line 1 names the core, then local gate commands, protected areas and proven traps with how to check each. Never restate the core.
7. Write it. Anchor every claim in a path, command, variable name or count that you read in this session. Get test, build and branch names from the project files. Drop a claim whose anchor you cannot find. Put no tool grants, hooks, scripts or runnable shell blocks in the artifact.
8. Record: version, origin, the item it derives from or none, the gap, up to 8 repo-relative anchors, date verified.
9. Self-check: one job; the description says when, not how (one that lists steps gets followed instead of the body); no generic advice; a clear done check.
10. Show the draft. After the user says go, submit it to the project's review step (the memory tool's proposal queue or a pull request), never straight into a live file or a generated copy (that gets overwritten). With neither, print the final text and its target path for the user to place. Then report what waits or was printed, how to accept or reject it, what you left out and why, and a few phrases that should and should not trigger it.

## Stops

- No need stated and no gap found.
- An existing item already covers it: report that instead.
- The review step rejects the draft: give the reason; do not resubmit the same text.
- A second artifact seems necessary: name it for a later run.

## Done means

- One proposal submitted or printed with its target path, or one plain reason why not.
- Every claim has an anchor you checked.
- The left-out list is printed and no live file was edited.

## Failure modes

- Three near-duplicate items pile up where one needed a wider trigger.
- Prose is written for something a test could enforce.
- A local path lands in a user-wide file that every other project then loads.
