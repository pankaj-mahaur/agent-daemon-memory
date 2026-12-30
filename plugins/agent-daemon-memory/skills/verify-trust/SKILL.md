---
name: verify-trust
description: "Checks whether the current diff's tests can be trusted: flags weakened, skipped or deleted tests and mutation-tests changed lines where a tool is installed. Use when the user types /agent-daemon-memory:verify-trust."
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/server/verify.mjs":*)
---
# agent-daemon memory: verify-trust

The user typed /agent-daemon-memory:verify-trust. Run this command once from the project folder and show its output to the user as it is:

```
node "${CLAUDE_PLUGIN_ROOT}/server/verify.mjs" trust
```

- It checks the diff's tests only (time-boxed, no downloads): tamper flags (weakened, skipped or deleted tests) and mutation results on changed lines where a mutation tool is already installed.
- Never call a check passed that the output doesn't show as passed.
- If it fails because the engine is missing (module not found for verify.mjs, or an unknown `verify` command), tell the user: "The verification engine is not installed yet: update the package." Don't try to run checks another way.
- If it fails for another reason, show the error and suggest `npx -y agent-daemon-memory@3.6.0-beta.3 doctor` in the user's own terminal.
