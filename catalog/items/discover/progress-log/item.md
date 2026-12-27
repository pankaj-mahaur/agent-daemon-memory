---
name: progress-log
description: "Use when a long build spans several sittings and you need a file that tracks where the job stands: done, doing, left to do, and what was broken before you started."
---
# Progress log

The running record of one piece of multi-sitting work, so the next session knows what is done, half done and left, and which breakage was there before. Keep one per piece of work, at a path you agree on, such as `docs/progress-<name>.md`; if one exists, update it.

## Fill in

- {work name}: the surface, feature or migration this log covers
- {updated}: date of this update, as YYYY-MM-DD
- {done}: finished items, each with how it was shown to work
- {in flight}: started items, each with where it stopped and the next action
- {remaining}: items not started
- {existing problems}: failures seen that this work did not cause, each with how you know
- {not verified}: what was built but never exercised for real

## Skeleton

```markdown
# Progress: {work name}
Updated: {updated}

## Complete
- {done}

## In flight
- {in flight}

## Remaining
- {remaining}

## Pre-existing problems
- {existing problems}

Not verified: {not verified}
```

## Rules

- Keep every heading. An empty "Pre-existing problems" reads "none seen", plus what you ran to look. A missing heading cannot be told apart from never having checked.
- Run the tests and build before your first edit and note what already fails. Afterwards you can rarely prove it was not yours.
- "Complete" needs proof on the same line. Written but not run belongs under "In flight".
- Move items between headings; do not list one twice.
- Before stopping, write the next action for each item in flight as something a newcomer can start.
