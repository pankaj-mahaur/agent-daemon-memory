---
name: estate-audit
description: "Use when asking what is running, broken or overlapping across jobs, hooks, CI, connectors, skills and scripts. Shows proof for each and what to repair, combine or retire."
---
# Estate audit

Take stock of everything automated or installed in a setup, prove what works, and recommend what to do with each item. Audit first; change nothing.

## When to use

- The user asks what is running, what is broken and what overlaps.
- Several ways of doing the same job have piled up.
- After a move to another tool or machine, to see what was not rebuilt.

## Not for

- Fixing one job already known to be broken: use <<item:debug-triage>>.
- Reviewing code.
- Measuring what instructions cost in context: use <<item:context-budget-audit>>.
- Judging the quality of skills: use <<item:skill-stocktake>>.

## Steps

1. Agree the scope (machines, repositories, accounts) and how old a success may be to still count. For a scheduled job, a good default is within its last expected run.
2. Read the live setup before forming theories. Look for what runs on a clock, what runs because something else happened (a commit, a push, an incoming request) and what a person or an assistant starts by hand, on your own machines and on hosted services.
   Read-only examples to adapt to the system:

```text
crontab -l                          (also other users and the system-wide cron files)
systemctl list-timers --all         (system timers)
systemctl --user list-timers --all  (user timers)
git config --show-origin --get core.hooksPath
gh workflow list --all              (includes disabled workflows on GitHub)
```

   List every surface you could not read, as unknown.
3. Put each item in one group, named after what its reader can do now:

| Group | It belongs here when | Not the group above, because |
|---|---|---|
| rely on it | a result inside the agreed age exists and you opened it: the file, row or message is there and not empty | |
| read its error | the latest attempt failed, or reported success and left nothing | its newest result is not one you can use |
| find when it stopped | it worked once, and then the results end with no error | nothing says it failed; it stopped being started, or its record is gone |
| get a first result | it is set up and no result was ever recorded | there is no last good date; a valid sign-in alone stays here |
| rebuild or forget | something expects it and it is not there | there is no definition to read either |

4. Attach proof and its date to each: file path, run record, log line, dated command output or the exact error. If you cannot check it, write "unknown" and what would settle it.
5. For every item outside the first group, write one plain sentence: what is wrong and what it costs if left alone.
6. Show the table (item, where defined, group, proof) before proposing any change.
7. For each item outside the first group, and each one that shares a job with another, ask in this order and stop at the first yes:
   - Does nobody use its result? Search for the output's path, table or channel in the other items, then ask the user. Retire it, and name what still depends on it.
   - Does another item write the same result from the same source? Compare what each reads and writes, not their names. Combine them: keep the one with the better proof, and name what only the other one does.
   - Is it needed and not reliable? Repair it, or rebuild it if it is missing.
   - None of these: leave it and say why.

   Put failures that cost something now ahead of tidying.
8. End with one next action.

## Stops

- Do not trigger jobs or send messages to test them; use only a harmless status or read call.
- Never print credential values.
- Delete, merge or repair only after the user says so.
- A request to take stock is not a request to rewrite.

## Done means

- Every item in scope has a group and proof, or "unknown" with a way to settle it.
- Every proposed retirement names its dependents, and what does the job instead or that nobody needs it.
- Nothing was changed.

## Failure modes

- Calling something live because a config or document mentions it.
- A job that reports success and produced nothing. Check the output, not the exit status; this is the failure that hides longest.
- Retiring a job without finding who reads its output.
- Answering from memory when the live setup can be read.
