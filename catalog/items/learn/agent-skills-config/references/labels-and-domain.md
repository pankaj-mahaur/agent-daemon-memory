# Labels and domain documents

Read when: drafting `docs/tracking/labels.md` or `docs/tracking/domain-docs.md`.

## Triage labels

```text
| Label here     | Put it on an issue when                          |
|----------------|--------------------------------------------------|
| unreviewed     | it is new and no maintainer has judged it        |
| awaiting-reply | work cannot go on until the reporter answers     |
| agent-task     | the description is enough to start building      |
| human-task     | it is specified, but an agent should not take it |
| declined       | you close it without doing it                    |
```

Replace the first column with the tracker's own label strings.

## Words and decisions

Give the real paths of the glossary and the decision records, or an index of them per area. Then add this table.

```text
| Situation                               | What to do                                                  |
|-----------------------------------------|-------------------------------------------------------------|
| a change would undo a recorded decision | name the record to the user and ask whether it still holds  |
| you name something in code or an issue  | take the glossary term, never one it lists as rejected      |
| no term fits                            | propose one and tell the user it is new                     |
| you start work in an area               | open its terms first, then the records that bear on the job |
| a listed file is absent                 | carry on; it gets written once there is something to say    |
```
