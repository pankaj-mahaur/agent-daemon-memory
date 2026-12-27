---
name: incident-postmortem
description: "Use when an outage or a bad release needs a written account, also if the same failure came back. Template for timeline, cause, what rollback left behind, follow-ups and status updates."
---
# Incident postmortem

Fill it soon after the service is stable, while logs and chat history still exist. Copy each time from a record, not from memory. Where you do not know, write "unknown". Look for an existing postmortem folder or template first; if there is none, save the report as a new file under `docs/postmortems/`.

If the same failure has happened before, link the earlier report and record why its follow-ups did not prevent this one.

The costly mistake is to treat "rolled back" as "fixed". A rollback puts old code back. It usually leaves everything the bad version already did.

## Fill in

- {title}: what broke, in the words a user would use
- {window}: first bad effect to confirmed recovery, with timezone
- {impact}: who was affected, doing what, how many or "unknown"
- {events}: time, what happened, where that is recorded
- {detected by}: alert, watch step or person
- {trigger}: the change or event that set it off
- {cause}: why the system let the trigger do harm
- {why not caught}: the test, review or check that should have stopped it
- {fix}: what restored service, and what still has to be repaired
- {recovery check}: what was looked at to say it is over
- {left behind}: effects the rollback did not undo
- {follow-ups}: action, owner, due date, proof it is done
- {lessons}: one line each
- {time and timezone}, {time}: when this update and the next one go out
- {who is affected and how}: in plain words
- {what is confirmed}, {what is still being checked}: two separate lists
- {current action}: the one thing being done now

## Skeleton

```markdown
# {title}
Window: {window} | Impact: {impact}
Status: draft / reviewed

## Timeline
| Time | What happened | Source |
|---|---|---|
| {events} |
Detected by: {detected by}

## Cause
Trigger: {trigger}
Cause: {cause}
Why it was not caught: {why not caught}

## Fix
{fix}
Recovery confirmed by: {recovery check}
```

```markdown
## What the rollback did not undo
{left behind}

## Follow-ups
| Action | Owner | Due | Done when |
|---|---|---|---|
| {follow-ups} |

## Lessons
{lessons}
```

For {left behind}, answer each line with "none, checked how" or what remains:

- schema changes and data written or deleted in the new shape
- messages, emails, payments and calls to other services already sent
- queued or scheduled jobs created by the bad version
- caches, search indexes and files it generated
- installed apps or open browser tabs still running the bad build
- flags, settings or secrets changed during the release or the response

Check the report before you share it:

- Subtract the first bad effect from the detection time. A long gap needs its own follow-up.
- The cause names something you can change. "Someone made an error" is where to ask why the system allowed it.
- No name is attached to fault; people appear as roles.
- Every follow-up has an owner and a "done when" that can be checked.
- Hand the lessons to wrap-up so they reach the next session.

## Status update

While the incident is open, and once when it ends, fill this short note. State only what you can back with a source. The text is for you to send; the agent never sends it.

```text
{title}: update {time and timezone}
Impact: {who is affected and how}
Known: {what is confirmed}
Unknown: {what is still being checked}
Doing now: {current action}
Next update: {time}
```

Give a clock time for the next update and send one then, even if the content is "no change". Write no cause you have not confirmed, no blame and no promised fix time you cannot hold.
