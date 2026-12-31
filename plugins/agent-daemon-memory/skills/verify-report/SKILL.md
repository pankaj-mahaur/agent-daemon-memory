---
name: verify-report
description: "Shows the summary of the last verification run in this project. Use when the user types /agent-daemon-memory:verify-report."
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/server/verify.mjs":*)
---
# agent-daemon memory: verify-report

The user typed /agent-daemon-memory:verify-report. Run this command once from the project folder and show its output to the user as it is:

```
node "${CLAUDE_PLUGIN_ROOT}/server/verify.mjs" report
```

- It reads the last summary file only: it runs no checks.
- If there is no summary yet, say so and suggest /agent-daemon-memory:verify-run.
- If it fails because the engine is missing (module not found for verify.mjs, or an unknown `verify` command), tell the user: "The verification engine is not installed yet: update the package." Don't try to run checks another way.
- If it fails for another reason, show the error and suggest `npx -y agent-daemon-memory@3.6.0-beta.4 doctor` in the user's own terminal.
