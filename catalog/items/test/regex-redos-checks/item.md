---
name: regex-redos-checks
description: "Use when a regex in a hook or input check stalls on long text, or a timed-out hook let a command run. Covers nested and quadratic patterns, safe rewrites and a timing test."
---
# Slow regex and hook timeouts

A guard that runs out of time may not guard at all. Nested repeats are the classic cause, and one open span after a common word is also enough.

`git\b[^;&|\n]*\s-f\b`, searched unanchored over repeated `git ` with no `-f`, took about 0.45 s at 40,000 characters and 9 s at 160,000 (one Node run). Twice the input costs about four times the time or more: every `git` starts a new scan to the end.

## Lessons

| When | Symptom | Cause | Fix | Not when |
|---|---|---|---|---|
| A repeat holds another repeat, or repeats that overlap, such as `(a+)+$` or `(\w+\s?)*$` | Freezes on a short input that almost matches | There are exponentially many ways to split the text, and a failing match tries them all | Let each character be matched in one way only, as in `\w+(?:\s\w+)*`, or use a linear-time engine | The repeated parts cannot match the same characters, as in `(?:\d+,)+` |
| A search pattern has a word followed by an open span, such as `[^;]*`, `.*`, `(?:\S+\s+)*` or `[\w.-]*`, then something that may be missing | Fast on every test, stalls on one long command or file | A backtracking engine retries from each place the word occurs, and each try reads to the end | Scan in one pass: split into segments, then look for the word and the target as tokens | The engine guarantees linear time, or input length is capped low before the match |
| You bound the span, such as `{0,200}`, to make it fast | The pattern is quick, and padding between word and target slips past it | The limit became part of the rule | Treat "word found, limit reached" as a hit or as unknown, never as clean | Missing a padded case is harmless, as in highlighting |
| A command hook guards a tool call in Claude Code | The hook hangs, and the call goes ahead | By default a timed-out `PreToolUse` command hook does not block | Make the check fast, and set `onFailure` to `block` on the handler (version 2.1.295 or later, checked 2026-12-24) | The hook only logs or formats |
| You replace a slow pattern with a hand-written scan | Speed is fine, and some inputs are now judged differently | The new code was checked only on the examples you thought of | Keep the old pattern as an oracle: run both on many short random strings built from its own words and separators, and fail on any difference | The behaviour is meant to change; list those cases as fixtures |
| You add a rule to a set that runs on untrusted text | One new rule makes the whole check slow again | Only matching was tested, never time | Time every rule on 1 MB of its own worst input in a test with a budget far under the hook timeout | Input cannot exceed a few kilobytes |

## Worst input for a rule

Repeat the rule's first word with its separator up to 1 MB and leave out the part that would complete the match. A matching input returns early and proves nothing. Also try one unbroken run of the characters each span accepts, ended by a character that cannot match, so that the match fails. Start short (20, 30, 40 characters), since nested repeats can stall there, then go up to 1 MB.

Run the timing in a child process with a kill limit: a stuck match blocks its thread, so a timer in the same thread never fires.
