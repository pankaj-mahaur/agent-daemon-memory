---
name: verify-run
description: "Checks the current diff: picks the test techniques that fit the change, runs them with the repo's own runner, and writes a summary with evidence. Use when the user types /agent-daemon-memory:verify-run."
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/server/verify.mjs":*)
---
# agent-daemon memory: verify-run

The user typed /agent-daemon-memory:verify-run. Run this command once from the project folder (one call: the engine runs every check inside it, time-boxed, about 5 minutes at most):

```
node "${CLAUDE_PLUGIN_ROOT}/server/verify.mjs" run --budget full --session "${CLAUDE_SESSION_ID}"
```

- Show the summary it prints as it is: techniques run and skipped (with why), what the engine did not check, pass and fail counts, trust flags, the next step, and the summary file's path.
- Never call a check passed that the summary doesn't show as passed. "No applicable technique" or "no tests" is not a pass: say so.
- When a check failed, offer to fix the code, not the test. Don't loosen, skip or delete a test to make it pass.
- If it fails because the engine is missing (module not found for verify.mjs, or an unknown `verify` command), tell the user: "The verification engine is not installed yet: update the package." Don't try to run checks another way.
- If it fails for another reason, show the error and suggest `npx -y agent-daemon-memory@3.6.0-beta.4 doctor` in the user's own terminal.
