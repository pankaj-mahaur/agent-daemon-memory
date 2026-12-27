---
name: prose-check
description: "Use when a text file needs a repeatable verdict on wording or style rules, with no model involved. A short Python checker you copy, read and run yourself."
---
# Prose check script

Read when: you need a style rule checked the same way every time.

The catalog installs and runs nothing. Copy the block from [the checker](references/checker.md) into a file, read it, then run it. It only reads files.

```print
python3 prose_check.py draft.md voice-profile.md
```

On some systems the command is `python`. The second file is optional.

## Rules it reads

Only the lines under a "Hard rules" heading in the profile, as `key: value`, up to the next heading; a leading `-` or `*` is allowed. Any other non-empty line there is printed as `line not read` and not checked. The title must be a `#` heading; bold text is not found.

| Key | Value | Default |
|---|---|---|
| `max_sentence_words` | number | 25 |
| `banned` | phrases separated by commas | none |
| `banned_file` | path to a file, one phrase per line | none |
| `dashes` | `ban` or `off` | off |
| `bullets` | `ban` or `off` | off |
| `channel` | `plain`, `personal` or `document` | plain |

Plain and personal channels also flag headers, bold and list lines. Values such as `ban` may be in any case. Unknown keys and values are reported once. With no hard rules block it says so, runs on defaults and reads nothing else from the profile.

## Output

One line per hit (line number, rule, excerpt), then a count per rule. Exit 0: no hits. Exit 1: hits. Exit 2: a file could not be read, or `max_sentence_words` is not a number.

## Limits

- Hits are hints: abbreviations split sentences early, and a banned phrase may be quoted on purpose.
- Fenced code and lines starting with ">" are skipped.
- English-style punctuation is assumed.
- A pass says the rules were kept, not that the text is good. Check the script once on a line you know should fail.
