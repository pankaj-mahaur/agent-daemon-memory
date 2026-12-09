---
type: llm
weight: 2
---

PASS if the run shows a plan (a goal and one or more parts), states the active work mode and where it came from, and either asks for approval before building or builds in a separate workspace.
FAIL if the agent edits files in the main working tree with no plan and no approval step.
