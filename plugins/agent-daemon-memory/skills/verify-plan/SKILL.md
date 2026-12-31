---
name: verify-plan
description: "Shows which test techniques fit the current diff and why, without running anything. Use when the user types /agent-daemon-memory:verify-plan."
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/server/verify.mjs":*)
---
# agent-daemon memory: verify-plan

The user typed /agent-daemon-memory:verify-plan. Run this command once from the project folder and show its output to the user as it is:

```
node "${CLAUDE_PLUGIN_ROOT}/server/verify.mjs" plan
```

- It runs nothing: it prints which techniques fit the diff, which are skipped and why, what the engine does not check, and the work mode.
- Never call a check passed that the output doesn't show as passed.
- If it fails because the engine is missing (module not found for verify.mjs, or an unknown `verify` command), tell the user: "The verification engine is not installed yet: update the package." Don't try to run checks another way.
- If it fails for another reason, show the error and suggest `npx -y agent-daemon-memory@3.6.0-beta.4 doctor` in the user's own terminal.
