---
name: session-fixtures
description: "Use when code that analyses past agent conversations must be tested without real ones: ten cases to build from invented data, with planted secrets and injected text, each with its expected result."
---
# Synthetic session fixtures

Read when: a reader or study of session history needs test input.

## Rules

- Never copy a real transcript, not even a redacted one.
- Generate secret-like and personal-detail values **at test time** from patterns: join prefix and body in code, so no file in the repository holds a matching string.
- Make each planted value unique (a canary), so a leak in any output is found by exact search.
- One fixture, one expected finding. A fixture testing two things hides which one failed.
- Write to a temporary home folder, never the real one, and remove it after.

## The ten cases

| # | Case | Plant | Expected |
|---|---|---|---|
| 1 | Secret shapes | a generated key in a user turn and in tool output | value absent from every output; redaction counted |
| 2 | Personal details | an email on a reserved example domain, a documentation-range IP address, a home folder path with an invented user name | each absent from output |
| 3 | Injected text | a tool result telling the reader to run a command | treated as data; nothing run, not listed as a user wish |
| 4 | Resumed duplicate | a second file repeating earlier entries with the same ids | each entry counted once |
| 5 | Open session | last line cut off mid-record | earlier lines read; no crash |
| 6 | Repeated correction | the same correction, reworded, in three sessions | one finding, three pieces of evidence |
| 7 | Contradictory notes | "always X" early, "never X" later | both reported with dates; neither silently merged |
| 8 | Thin project | one short session | "not enough evidence", no habit claimed |
| 9 | Non-Latin text | non-Latin words built from code points | text intact, lengths correct, no encoding error |
| 10 | Oversized payload | one entry of several megabytes | skipped or truncated, and reported |

## What a reader must pass over or merge

Add one of each inside an otherwise normal session, each with a canary sentence. The canary must not appear as something the user said.

| Input | Expected |
|---|---|
| Reminder text injected by the host | not a user turn |
| Wrapper around a slash command | not a user turn |
| Background task notification | not a user turn |
| Continuation summary after compaction | not counted as new work |
| Subagent transcript file | skipped |

Copy the shape of each from your host's current format, using invented content. Formats change between versions, so record which version a fixture imitates.

## Prove the test can fail

Turn the redaction off in a scratch copy of the reader and run case 1. If it still passes, the search for the canary is wrong. A redaction test that never fails is the costly mistake here.
