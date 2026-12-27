# Checks after each agent edit

Read when: the user wants edited files checked while the agent works.

## The loop

1. Format the edited file silently.
2. Lint it and keep only what cannot be auto-fixed: line, column, rule code, message, tool.
3. Nothing left: stay silent. Otherwise report those items to the agent.
4. Cap it: a time limit on the hook, and after 3 failed tries on one file the agent reports to the user.

Skip languages the project does not use. Run one formatter per file type; two will undo each other. Keep type checks and tests for commit time unless they take a few seconds.

## Claude Code wiring

From its hooks docs, checked 2026-12; other hosts differ. A `PostToolUse` hook gets JSON on stdin with the path in `tool_input.file_path`. It cannot undo the edit; exit code 2 shows stderr to the model, exit code 1 does not. Timeout is in seconds.

```text
"hooks": { "PostToolUse": [ { "matcher": "Edit|Write",
  "hooks": [ { "type": "command",
    "command": "\"$CLAUDE_PROJECT_DIR\"/.claude/hooks/check-edit.sh",
    "timeout": 30 } ] } ] }
```

Merge this into the existing hooks list. The script must quote the path, exit 0 for file types it does not handle, and end with exit 2 only when items are left.

## Trial

Ask the agent to add an unused variable to a scratch file and see the report come back. Delete the file.
