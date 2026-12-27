---
name: lesson-note-shape
description: "Use when writing or rewriting one memory note about a correction, mistake or discovery. A fill-in layout so every learning reads the same way: reason, where it applies, how to re-test."
---
# Lesson note shape

Not for: the running list of traps a project has hit (gotcha-ledger).

One lesson per note, about 1 to 2.5 KB. Before writing, check three things:

- Cheapest durable form: a mechanical check beats a standing rule, and a rule beats a note. If the lesson already came back once, more words will not help: use <<item:enforcement-ladder>>.
- Durability: would a later, unrelated job be done differently because of it? If not, put it in the day's log only.
- Existing notes: search them for this lesson. If one covers it, extend or supersede that note instead of adding a second.

## Fill in

- {lesson sentence}: the lesson as a full sentence; use it as the file name too, not a topic label or a type prefix
- {kind}: correction (you pushed back), preference (a standing request no mistake prompted), gotcha (a snare in a tool or library), project fact, environment fact or reference
- {why}: what broke or what was measured, with numbers if there are any
- {action}: what to do next time
- {trigger}: the situation that should bring this up
- {limit}: where it does not apply, and the scope (this project or all)
- {check}: a command, search or file test that shows it still holds
- {evidence}: a count and the number of independent origins, with no person's name
- {date}: when it was last checked
- {status}: current, or superseded by which note
- {links}: related notes, or none

A confidence line is optional guidance.

## Skeleton

```text
# {lesson sentence}
kind: {kind}
why: {why}
how to apply: {action}
use when: {trigger}
not when: {limit}
verify: {check}
evidence: {evidence}
verified-at: {date}
status: {status}
links: {links}
```

Rules that keep a note usable:

- No verify line means it can never be re-tested: mark the note incomplete.
- Keep progress, branches, counts and pending work in a project document; the note only points at it.
- Do not point at a temporary file. Copy what must survive into the project.
- A permission given for one flow needs its scope and its end, or it keeps applying.
- A preference true for one project names that project. A lesson that holds across projects goes to shared memory.
- "Locked" or "final" means do not reopen without the user. It does not mean permanent.
- When a note is replaced, mark that at its top. Keep it only if the general lesson still helps.
- Open every linked note once. Unchecked links rot.
