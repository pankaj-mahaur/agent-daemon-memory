# Reviewer brief

Read when: writing what a reviewer receives.

```markdown
Review this change: <diff or revision range>
It is done when: <observable conditions>
Skip: style points; items already declined, each with its reason; out of scope areas.
For each finding: severity (critical, high, medium, low), file and line, the input or
state that makes it fail, and a fix.
"Nothing clears the bar" is a valid answer.
You may read and run checks on a copy. Do not edit, commit or push.
```

Leave out why the change was made this way and what you suspect. A reviewer told either tends to confirm it.

For the attacking reviewer, replace the first line with "Try to defeat this protection", and limit it to a disposable copy.
