---
name: report
description: "Shows whether agent-daemon memory is working in this project: what it captured, what waits for review, what it recalled. Use when the user types /agent-daemon-memory:report."
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/server/report.mjs":*)
---
# agent-daemon memory: report

The user typed /agent-daemon-memory:report. Run this command once from the project folder and show its output to the user as it is:

```
node "${CLAUDE_PLUGIN_ROOT}/server/report.mjs"
```

- It reads the local memory store only: nothing leaves this computer.
- If it fails, show the error and suggest `npx -y agent-daemon-memory@3.6.0-beta.1 doctor` in the user's own terminal.
