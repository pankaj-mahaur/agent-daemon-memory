---
name: flows-overlay-json
description: "Use when a team wants a repository flows-overlay.json: once accepted it caps parallel waves and limits the saved run profile; checks, roles and bindings are only recorded. Printed, never written."
---
# Flows overlay file

A committed file, `flows-overlay.json`, that holds flows settings for one repository. Only two of its keys change how a run behaves. It sits in the memory plugin's folder at the repository root; `flows overlay lint` prints the exact path when the file is missing. It cannot loosen a guard or a cap. Print the filled skeleton for the person to save; do not write the file yourself.

Committing it changes nothing. Each user accepts it in their own terminal with the memory plugin's `flows overlay accept` verb (`lint` checks it first). The trap: after an edit, the previously accepted copy stays in force until accepted again, and deleting the file does not remove it; `flows overlay forget` does.

## What each key does

Keep only the keys you need; `version` is required and unknown keys are refused. The whole file holds at most 8,000 bytes and no secrets.

Applied to runs:

- `caps.wave`: 1, 2 or 3. It can lower the user's cap, never raise it.
- `profiles`: from `default`, `quality`, `budget`, `inherit`. It replaces only the user's saved profile: one outside the list becomes the nearest allowed one at or above it, else the strongest allowed. A choice made for one run at the start question (quality, or the user's own model) is not restricted.

Recorded and shown, not run or injected:

- `checks`: at most 8 commands, one line each, 200 characters each. No run executes them because they are here; they are added to the allow-rule block that `flows status --allow` prints. To gate a run, give the same commands as its exit checks.
- `roles`: plain prose per role, 600 characters each, 2,000 in all, no code fences or markup. The text is linted and printed by `flows overlay`, and the context output names the roles; agents are not handed it. Put a rule that must reach a reviewer in the run's instructions.
- `bindings`: slot to skill name, for slots the user bound nothing; slots are `clarify`, `plan`, `tdd`, `diagnose`, `review`, `verify`, `research`, `finish`. The context output lists them as short hashes; no flows skill or workflow loads the skill from it.

## Fill in

- {check command}: a command that already passes on a clean checkout
- {slot}: one of the slots above
- {skill name}: lowercase name of a skill your teammates also have
- {wave cap}: a number from 1 to 3
- {allowed profile}: one of the profiles above
- {role}: a flows role such as `reviewer`, `tester` or `implementer`
- {role rule}: one or two sentences for that role

## Skeleton

```json
{
  "version": 1,
  "checks": [
    "{check command}"
  ],
  "bindings": {
    "{slot}": "{skill name}"
  },
  "caps": {
    "wave": {wave cap}
  },
  "profiles": [
    "{allowed profile}"
  ],
  "roles": {
    "{role}": "{role rule}"
  }
}
```
