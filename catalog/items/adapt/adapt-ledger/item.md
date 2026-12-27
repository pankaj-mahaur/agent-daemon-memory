---
name: adapt-ledger
description: "Use when fitting a coding agent's setup to a project takes several sessions. A short ledger of stage, next action, artifact versions, profile revision and parked gaps."
---
# Setup adaptation ledger

One small file that lets the next session resume fitting the agent setup to a project. It records position only. General hand-over matters (tried and failed, open questions) belong in a handoff note.

## Fill in

Find the existing ledger first and update it in place. Look where the user's handoff notes already live, otherwise at a path agreed with the user that version control ignores; save it there too. A second ledger means nobody knows which is true.

- {project}, {branch}, {commit}: {commit} is the short hash. Without version control, write a date and add "staleness cannot be checked".
- {tree}: "clean" or the list of changed files.
- {date}: date of the last refresh or tune-up, or "never".
- {goal}: what fitting the setup should achieve, in one sentence.
- {note}: path of the handoff note, or "none".
- {limit}, {reason}: a user limit, declined option or failed approach, and why.
- {stage}: use the stage names of whatever process you follow, with done, current and skipped.
- {next}: one action that can start at once, naming the file or command.
- {artifact}, {kind}, {version}, {verified}: one row per thing produced. {verified} is the date you checked it works; write "not checked" if it was only created.
- {profile}: commit and date the picture of the project was built from. This is often older than {commit}.
- {gap}, {why}: found and deliberately left.

Keep private paths and secrets out. Show the draft, name the place it will be saved, and write it once the user says yes. The file stays on the user's machine; a team that wants it shared adds a docs page by hand.

## Skeleton

```markdown
# Adaptation ledger: {project}
At: {branch} @ {commit}, {tree}

Goal: {goal}
Stage: {stage} (done: ...; skipped: ...)
Next: {next}
Handoff note: {note}
Do not: {limit} ({reason})

| Artifact | Kind | Version | Verified |
|---|---|---|---|
| {artifact} | {kind} | {version} | {verified} |

Profile built from: {profile}
Last refresh: {date}
Last tune-up: {date}

Parked gaps:
- {gap}: {why}
```

On resume, before acting:

1. Compare {profile} and {commit} with the project now. New commits mean rows may be stale: say which.
2. Check that the goal still agrees with the project's instruction file.
3. Look for artifacts made after the ledger was saved and never recorded. This is the usual cause of work being done twice.

At session start, give at most five lines: stage, next action, what looks stale.
