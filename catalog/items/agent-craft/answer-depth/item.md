---
name: answer-depth
description: "Use when the user wants to set how long or deep answers are, such as short, tldr or full deep dive. Keeps a brief, standard or full level until changed."
---
# Answer depth

## Rule

The user says how much they want to read. Keep that level until the user changes it.

| Level | What the answer holds |
|---|---|
| brief | the conclusion and the one fact it rests on |
| standard | the conclusion, how you got there and an example where it helps |
| full | the above plus other options, their costs, edge cases and complete code |

Take the level from the user's own words, however they put it, and apply it at once. If they ask what the choices are, describe the three in a line each. If they ask how long an answer will be, give a rough word count and call it a guess.

## Why

Asking again each turn, or drifting back to long answers, undoes the choice. Padding to fill a level wastes what the user tried to save.

## Exceptions

- Risk, data-loss and security warnings and needed confirmations appear at every level.
- Requested commands or code stay complete.
- If a level cannot hold an honest answer, say so in one line.
- A one-line question needs no level.
