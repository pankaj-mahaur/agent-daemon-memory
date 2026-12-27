---
name: delegated-output-check
description: "Use when a subagent or another agent says it fixed something, tests pass, or quotes code or a bug. Treat each claim as unproven and check it is true at the source before you act or tell the user."
---
# Delegated output check

## Rule

A helper's report is a claim, not evidence. Before you edit or tell the user because of it:

1. Open each cited line yourself. Rerun each check it calls passing. Open the files it says it changed.
2. If it says it failed, still list its output folder: it may have written files.
3. Act only on what held, and say what you dropped.
4. A second wrong item in a short list: stop sampling and redo the whole read yourself.
5. A file that changed while the helper read it voids that verdict.
6. When it refutes something, read why. It may reject the wording and miss the defect.

## Why

A report is rebuilt from memory of the files. It can quote code that was never there, call a present guard missing or report a check that never ran, in the same sure voice as its correct findings. Say a helper reports a block repeated in a handler: you open the file, find it once and change nothing.

## Exceptions

- You ran the named test yourself and its output settles the claim.
- You only pass the report on, marked "reported by a helper, not checked".
- The answer changes nothing, or the summary itself is what was asked for.
