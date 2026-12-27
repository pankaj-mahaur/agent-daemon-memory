# Mutation table

Read when: you record the breaks and write the report.

One row per break. "Verdict" is caught, survived, or unprovable here.

```text
| check | mutation applied | expected red | observed (exit, message) | restored | verdict |
|---|---|---|---|---|---|
| {test or gate name} | {file, line, change} | {assertion that should fail} | {output as seen} | {yes, diff clean} | {verdict} |
```

A survivor gets a new test and a second row showing the same break now caught.
