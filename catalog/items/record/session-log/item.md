---
name: session-log
description: "Use when adding one dated entry to a project's session log. A fixed layout for status, work done, decisions, next steps and files, at most 15 lines, newest first."
---
# Session log entry

A session log is the raw record of what happened on a project. It grows old quickly, so each entry stays short: at most 15 lines, the newest at the top of a monthly file.

A trivial change gets no entry. Write one after a task that changed something, decided something or left work open.

## Find the log first

Look in the project's instruction file and docs folder for the log already in use, and add to it. If there is none, ask once, and offer `docs/session-log/YYYY-MM.md` as the default.

## Fill in

- {date from the system}: the output of the system date command, as YYYY-MM-DD. Never from memory or a file name.
- {short title}: the task in a few words, so it can be found by scanning headings.
- {status: completed, in progress or blocked}: exactly one. Completed only when a check you ran shows it.
- {what was done, with counts you saw}: results, with a number only when a command or a file showed it.
- {decisions and why}: each choice, its reason and what was turned down, or "none".
- {next steps}: actions someone can start.
- {files changed, paths only}: paths from the project root, no contents.
- {unverified claims, marked}: what is stated but not checked, or "none".
- {next session must start with}: the single first action.

## Skeleton

```markdown
### {date from the system} - {short title}
Status: {status: completed, in progress or blocked}
Done: {what was done, with counts you saw}
Decisions: {decisions and why}
Next: {next steps}
Files: {files changed, paths only}
Unverified: {unverified claims, marked}
Next session must start with: {next session must start with}
```

Filled in, with invented names:

```markdown
### 2027-03-04 - Retry for the invoice export
Status: in progress
Done: added one retry on timeout to the export job; 12 of 12 export tests passed.
Decisions: one retry, not three, because a repeated upload can create duplicate files.
Next: add an idempotency key, then raise the retry count.
Files: src/export/job.js, test/export-job.test.js
Unverified: whether the storage service rejects a duplicate upload.
Next session must start with: find where the storage client can take a key.
```

Before you save it:

- Remove keys, tokens, passwords, email addresses, phone numbers and home folder paths, and leave out anything marked private.
- Name a branch, never the hash at its tip, which moves.
- Keep the log out of version control unless the user chose to track it.
- Correct an old entry by adding a new one, so the history stays true.
- When a new month starts, open a new file and add its row to the log index, if the project keeps one.
- If the log cannot be written, say so and give the entry in the reply.

A fact the next reader needs, or a trap worth keeping, belongs in a document that lasts. <<item:wrap-up>> closes a whole piece of work with its handoff.
