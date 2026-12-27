---
name: agent-brief
description: "Use when writing up a task or ticket for an agent to start cold later, with no chat history. A template for expected behaviour, acceptance criteria and scope that stays true as code moves."
---
# Agent brief

A note that lets someone finish a task later when all they have is the note. Put it where the work is tracked and treat earlier discussion as history, not as instructions. It installs as a new file at `docs/templates/agent-brief.md`.

## Fill in

- {summary}: the outcome in one sentence
- {category}: the kind of work, using the labels your tracker already has
- {current}: what happens today; for a fault, say which parts you saw yourself and which you only heard about
- {desired}: how it should behave afterwards, including failures and unusual input
- {criteria}: one checkbox per observable result
- {out of scope}: nearby things someone might be tempted to change but should not
- {interfaces}: the named types, functions or settings involved, and the change each needs

Rules:

- Name behaviour and symbols, never a file location or line: the code may have moved by the time anyone reads this.
- Describe the result and leave the route to whoever does the work.
- If a behaviour has no checkbox, add one or drop the behaviour.
- Copy in any decision the work depends on; a pointer to a conversation is not enough.
- If the task has to stay with a person, say what blocks handing it over, such as missing access or an open choice.
- When the project wants model-written text marked, mark it.

## Skeleton

```markdown
## {summary}
Kind: {category}

### Today
{current}

### Wanted
{desired}

### Done when
- [ ] {criteria}

### Leave alone
{out of scope}

### Where it connects
{interfaces}
```

## Line by line

A date-range report that loses its final day, filled in two ways:

| Field | Too thin to start from | Enough to start from |
|---|---|---|
| Summary | Fix the report | A date-range report includes entries from its end date |
| Kind | left empty | bug |
| Today | Totals look wrong | Entries made during the end date are missing (seen on screen; downloads not checked) |
| Wanted | Make it work | Start and end dates both count in full, in the viewer's time zone |
| Done when | It is tested | [ ] an entry late on the end date is listed [ ] a range of one day shows that day's entries [ ] an entry from the following day is not listed |
| Leave alone | left empty | The date picker and the names of saved reports |
| Where it connects | Line 80 of `report.js` | The end bound of the report query covers the whole end date |

For new behaviour, "Today" says what people are unable to do and what that costs them. Give the criteria at least one thing that must not happen, such as missed runs firing all at once when a paused job resumes.
