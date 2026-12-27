---
name: needs-brief
description: "Use when writing down, in a person's own words, what they will never accept, what they would rather have and what can wait. A blank Needs Brief of at most 40 lines that keeps guesses apart."
---
# Needs Brief

The page the user corrects before any rule or add-on is built from their answers. At most 40 lines in all. It records what was said, not your plan.

The costly mistake is tidying: "try not to touch the config" becomes "never edit config", the user skims and agrees, and the stronger rule gets enforced. Copy the words first, then add your reading beside them.

## Fill in

- {project}, {date}: the folder or product by name; the date from the system clock.
- {quote}: the user's words, cut to the telling part, never reworded or translated. No quote, no line, except under Unconfirmed.
- {meaning}: your reading in one clause, naming the thing each "it" or "that" points to.
- {check}: a command, a number or an observable sign that shows the line is being honoured; `open` if you have none.
- {where}, {question}: the file or event behind a guess, and the one question that settles an Unconfirmed line.
- Hard nos: things that must not happen, including options the user turned down. These are the rule candidates.
- Preferences: how the user likes work done, where an exception is tolerable.
- Goals: what they want to be true in the coming weeks.
- Later: anything left over, one line each.
- Unconfirmed: what you inferred from files or behaviour, with where you saw it. A guess stays here until the user says it.

One wish per line. Two answers that conflict go on one Unconfirmed line, both quoted, with the question that would settle them. Write a secret or an account as its role, never its value. Drop an empty section. Over 40 lines, merge repeats and move the weakest to the backlog; do not shrink the quotes into paraphrase.

## Skeleton

```markdown
# Needs Brief: {project}, {date}

## Hard nos
- "{quote}": {meaning}. Check: {check}

## Preferences
- "{quote}": {meaning}. Check: {check}

## Goals
- "{quote}": {meaning}. Check: {check}

## Later
- "{quote}": {meaning}

## Unconfirmed
- {meaning} (seen in {where}). Ask: {question}
- "{quote}" against "{quote}". Ask: {question}

Change any line that is not what you meant.
```

Show the whole brief and wait for the reply. Silence on a line is not agreement to build from it if the reply only covered other lines; ask about each hard no still untouched.
