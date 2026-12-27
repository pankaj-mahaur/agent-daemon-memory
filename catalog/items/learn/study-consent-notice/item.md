---
name: study-consent-notice
description: "Use when a study of past agent sessions is about to start, to show what will be read, who receives it, where the results go and how to delete them, and to wait for a clear yes."
---
# Session history study consent notice

Show the filled notice before any history file is opened. Listing paths, sizes and dates to fill it is the limit until the answer is a plain yes. A reply that only asks a question, or says "maybe", is a no for now.

The trap: reading a file locally is not local processing. Whatever the model reads is sent to the model provider, including secrets and other people's words pasted into old sessions.

Checked against the Claude Code data usage page on 2026-12-25. For another tool, replace the provider and storage fields from its own documentation and do not reuse these numbers.

- Claude Code keeps transcripts in plain text in the `.claude/projects` folder of your home directory, for 30 days by default (`cleanupPeriodDays` changes it). Older sessions may be gone.
- Consumer plans (Free, Pro, Max): if the model-improvement setting is on, data is used for training and kept 5 years; if off, kept 30 days.
- Team, Enterprise and API: not used for training unless the organisation opted in; standard retention is 30 days.

## Fill in

- {requester}: who is asking to run the study
- {question}: the one thing the study should answer
- {sources}: exact folders or files to be read
- {span}: first and last date covered
- {volume}: number of files and total size, counted and not guessed
- {sent}: what goes to the model in this run, plus the lighter or heavier run that can be chosen instead and what each sends
- {rough cost}: estimated tokens or share of the usage limit, and time, marked as an estimate
- {excluded}: projects or folders left out, or "none"
- {recipient}: the model provider that receives what is read
- {plan and retention}: the account type, its training setting and retention period, as the person confirms them
- {output path}: a new folder for results and working copies, outside any repository or one that git ignores
- {who sees it}: everyone who can open that folder, including through sync or backup
- {delete steps}: how to remove the results and any working copies

## Skeleton

```markdown
# Before anything is read

Asked by: {requester}
Question: {question}

Will be read: {sources}
Period: {span}
Size: {volume}
Left out: {excluded}
Sent to the model in this run: {sent}
Rough cost: {rough cost}

Who receives it: the text that is read goes to {recipient}. Account and retention: {plan and retention}.
Results are written to: {output path}
Who can see them: {who sees it}
To delete them: {delete steps}

Deleting the results does not delete what the provider already received, or the original transcripts.

History that belongs to someone else, or a shared machine account, is left out unless that person has agreed themselves.
Results and working copies may quote your prompts word for word.
Other people's names inside sentences are not removed automatically.
Secrets noticed along the way are not copied into the results.

You can say no, or narrow the folders or dates. Start? (yes / no / change)
```
