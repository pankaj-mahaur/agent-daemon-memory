---
name: plan-write
description: "Writes the change plan: title, goal, the files to create or edit, a checklist, acceptance criteria and risks, as one plan_write call. Use when the plan-change skill or the user's plan command asks for a plan."
when_to_use: "A plan is needed before a big change and none exists for this session."
disable-model-invocation: true
user-invocable: false
allowed-tools: mcp__plugin_agent-daemon-memory_agent-daemon-memory__plan_get, mcp__agent-daemon-memory__plan_get, mcp__plugin_agent-daemon-memory_agent-daemon-memory__plan_write, mcp__agent-daemon-memory__plan_write
---

# Write the plan

Cost: about 1 turn and 1.5k tokens. Read the code first (the files you will touch, the callers, the tests), then write the plan in one `plan_write` call, action `submit`.

## What goes in

- `title` (up to 120 characters): the change in a few words.
- `goal` (up to 300): what it achieves and why, in a sentence or two.
- `files`: every file the change creates (`new`) or edits (`edit`), as `{path, mode}`, at most 40. A path is relative to the project. A pattern with a wildcard is allowed for an edit; a new file needs its own path.
- `checklist`: the steps in order, at most 20, each one a thing that can be finished and ticked.
- `acceptance` (at least 1, at most 10): how to tell that it is done. Observable: a command and its result, a screen, a count.
- `risks` (optional, at most 8): what could go wrong.

Keep each line under 160 characters. No secrets, no tokens, no passwords.

## What the tool checks

A plan with no files or no acceptance criteria is refused. A path that leaves the project is refused. A warning (an `edit` file that does not exist, a `new` file whose folder does not exist) is shown and does not stop the plan: fix it if the plan is wrong, leave it if the plan creates that folder.

## After the call

The plan is recorded and nothing waits for it. Say in one sentence what it covers, then start on step 1 (`../plan-track/SKILL.md` says how to keep it current). Without a session id the tool stores nothing: keep the steps in your own notes and go on.
