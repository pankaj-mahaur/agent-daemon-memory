---
name: log-reading-guide
description: "Use when a log, stack trace or crash dump has to explain what failed. A reading order, a crash-dump card and a report shape that keeps proof apart from inference."
---
# Log reading guide

Read when: a log, stack trace or crash dump has to explain what failed, and you need to keep proof apart from guesswork.

Reading changes nothing. Do not restart, reconfigure or tidy the system while you diagnose.

## Reading order

1. Fix the time of the failure, with the time zone of every source and any clock offset between them. Correlating two logs without this gives wrong causes.
2. Find the first error, not the last or loudest. Later lines are often fallout. Read a window before it.
3. Count. Group messages after replacing ids, numbers and paths with a placeholder. One program failing again and again points elsewhere than several failing together.
4. Rule out the dull causes: out of memory (kernel or journal kill messages), full disk, permissions, a restart or deploy, an expired credential. A process killed for memory is not by itself buggy.
5. Line the timestamp up with file modification times, neighbouring lines from other processes, and recent package, config or release changes. A file changed in the same second is a strong hint at the trigger.
6. Read the trace: error type and message, then the first frame in code you own. Follow chained causes to the innermost. Check the print order of your runtime: Python prints the newest call last and an original exception before the one it led to; Java prints the outer exception first and the causes below under "Caused by". A library frame is where it surfaced, often not where it began.
7. If requests carry a correlation id, follow one request across services.
8. Write down what is missing: rotated files, sampling, truncated lines, a log level too high. No line is not proof that nothing happened.

## Crashes with a dump

| File | Read when: |
|---|---|
| references/linux-crash.md | a process crashed or vanished on Linux |

1. Get the summary: signal, executable, command line, time. The command line often names the job in hand, which is much of the explanation.
2. List earlier crashes of the same program: one-off or pattern.
3. Check memory and memory-killer messages.
4. Read all threads. The others show pending work (loading, talking to another process, graphics queues) that can point at the cause when the faulting function has no name.
5. Note third-party code loaded in the process (plugins, extensions, drivers). Flag it; blame it only with evidence.
6. Resolve symbols if you can. Where frames stay unresolved, say so and never guess a function name. The library of each frame and the role of the thread still tell you something.
7. Treat the dump as the process memory: secrets and personal files are in it. Extract only to a new private temporary file, delete that copy afterwards, and never attach or share it. Strip secrets and personal data from log excerpts too.

## Report

```text
Failed: what, and what it was doing
Proven: facts, each with its source line or frame
Inferred: the likely mechanism, and what would confirm it
Data lost: yes, no or unknown; where it may be recovered
Recurrence: how likely, and what would prevent it
Missing: evidence you could not get
```

Before you write "data lost", look in the trash, autosave files and backups. If the cause is ambiguous, say it is.

## Traps

- A plausible story standing in for evidence.
- An extension blamed because it is present.
- "It stopped happening" reported as fixed.
