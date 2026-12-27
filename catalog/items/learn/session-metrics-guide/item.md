---
name: session-metrics-guide
description: "Use when you report or compare numbers from your agent session history. Defines a real prompt, session and friction rate, the task mix views and the coverage a report must state."
---

# Session metrics guide

Read when: you are about to quote a number from a history of agent sessions, or two such numbers disagree.

This holds definitions and report layout, not results.

## Definitions box

Print it with every report.

| Term | Meaning |
|---|---|
| real prompt | text a person typed. Leave out continuation summaries, task and agent notifications, command echoes, tool results, pasted command output and injected reminders |
| session | one open session. If it was summarised several times with different durations, count it once and keep the latest |
| subagent launch | counted from the subagent's own transcript file. An agent tool call event is a different count: name which one, and never set them side by side unnamed |
| time | state the time zone |
| top-N tool counts | per-session "top" lists give lower bounds, not totals |
| extraction version | which filters produced the numbers. When the filters change, regenerate every document that quotes old figures |

## Volume and rhythm

| Metric | Formula or rule |
|---|---|
| sessions per week | sessions of a project / weeks in the period |
| prompts per session | median and mean, plus the share of all prompts held by the 10 largest sessions |
| prompt length | count per bucket; print the bucket edges |
| long sessions | sessions that span several days |
| queue ratio | messages typed while the agent worked / real prompts; also the share of sessions with more queued than direct |

## Friction and tools

| Metric | Formula or rule |
|---|---|
| friction rate | (interrupts + permission denials) / real prompts; say which surfaces record these at all |
| plan mode | plan-mode sessions per month |
| skills and commands | two separate rankings: skill firings, and typed slash commands |
| subagents | launches, tool events, and share of sessions using any |
| compaction | compaction events next to typed compact commands: shows whether the person or the tool compacts |
| edits to writes | a hint of revising versus building, not proof |

A surface that does not record a field gets "not recorded", never zero.

## Task mix

Classes: new feature; review or audit; setup or tooling; research; content; deploy or operations; design or UI; memory or status; documentation; git or release; bug; refactor; other. Adjust the list to the work the sessions actually show. Keep trivial or dead sessions and unclassified ones on their own lines.

Always show two views:

1. The type of each session's opening request.
2. Substantive prompts only: about 50 to 1,500 characters, pastes excluded.

Bug and interface work often arrives deep inside a long session, so the first view alone understates it.

## Coverage and confidence

- Coverage table: each source with its session or file count, date range and status: read in full, counted only, skipped by rule, unreadable, or left out on purpose (such as agent and reviewer sub-sessions).
- Accuracy line: keyword classification gives rank indicators, not measurements. State the error you found by checking a sample by eye, or say that no check was done.
- Share per surface by month. One person may use several surfaces for different jobs, so never describe one surface as the whole.
- Then-versus-now table: same definitions on both sides, or mark the pair "not comparable".
- Groups with few sessions are labelled low confidence; print the threshold. Two folders that are one product at two stages are merged or labelled.
- End with a limits section.

## Traps

- Machine text fed to a classifier inflates every language and behaviour rate. Read examples from each class.
- A near-zero finding can be a parsing fault that put sessions in the wrong bucket. Check before reporting that something is absent.
- Old summary files stay in the folder and get quoted. Regenerate or delete them.
- A detail taken from pasted text is "as described by the user", not a verified fact.
- A handful of prompts is neither noise to drop nor enough for a profile.
