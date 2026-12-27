---
name: audit-progress
description: "Use when many findings, lint complaints or upgrade items will be fixed over several sessions: a running progress file saying what is done and which chunk is next, for a fresh session to pick up."
---

# Audit progress file

One file that carries a list of findings (security audit, review backlog, lint backlog, upgrade plan) across sessions. A new session reads it alone and knows the next chunk. It is also the findings ledger. Use it from three findings upward.

## Fill in

Look for an existing progress file first and continue it.

- {audit name}: short name of the audit.
- {date}: the day the file is started.
- {source of findings}: the report or list being worked.
- {progress file path}: where this file lives. Default is the repository root, or the top folder when it holds several repositories. If the repository is public or widely shared and the list holds unfixed security findings, keep the file in a private place outside it. Never write secrets into the file.
- {verify commands}: the type check, lint and test commands that prove a chunk.
- {last updated pin}: date and HEAD hash, per repository.

Audits go stale: lines move, files get renamed, behaviour differs from the description. Re-read each finding against current code before fixing it, then fix the real problem where it now is, or close it with the file and line that supersede it.

## Skeleton

Header, rules and findings:

```markdown
# Audit progress: {audit name}
Started {date}. Source: {source of findings}. File: {progress file path}

## 1. Background
Audited by / when / perimeter (files and subsystems in scope):

## 2. Ground rules
- Commit only on approval. One concern per commit.
- Deferred by design: refactors, upgrades, schema migrations (own session each).
- Stop and ask about:
- Order: re-check, then severity, small and isolated first within a level.
- Verify with: {verify commands}
- Rows are never deleted. On a status change, edit the row's Status cell so it shows the current state, and add a dated line (old and new status) to that finding's chunk, or to section 5 or 6.
- "Verified" only when a command ran; name its output.
- A failing check keeps the chunk in progress.

## 3. Findings
| Id | Severity | Where | Finding | Failing scenario | Status | Chunk | Commit |
|---|---|---|---|---|---|---|---|
```

Status is one of:
- open: not started.
- in progress: being worked, or its check fails.
- done: fixed, and its check ran and passed.
- already in place: the fix was there before this work began.
- resolved-by-analysis: no change needed after reading the code.
- deferred-by-design: postponed on purpose, with a reason.

Records:

```markdown
## 4. Chunks
### Chunk 1
Findings / root cause in the real code / scope / plan:
Check run and result / decision / left out on purpose:
Status changes (date, id, from, to):

## 5. Resolved without a change
- id: evidence (file and line)

## 6. Deferred
- id: why it waits / what reopens it

## 7. Files touched

## 8. Files deliberately not touched
- path: why (including files someone else owns)

## 9. Commits
| Repository | Chunk | Hash | Subject |
|---|---|---|---|

Last updated: {last updated pin}
```

On resume: read the file, compare the pin with the current HEAD, re-check the cited lines, then take the next open row by the order rule. Update the file as statuses change; a plan that lives only in the chat is lost when the session is cut. A finding that does not apply gets a one-sentence reason.
