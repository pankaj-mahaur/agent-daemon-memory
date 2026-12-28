---
name: packs
description: "Shows the plan, handoff, map and skills packs: every switch with its default and how to turn it off, whether the data verifies, whether the session-start lines can show. Use when the user types /agent-daemon-memory:packs [status]."
argument-hint: "[status]"
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/server/packs.mjs" status:*)
---
# agent-daemon memory: packs

The user typed /agent-daemon-memory:packs, maybe followed by status, off or config.

Run this command once from the project folder and show its output to the user as it is:

```
node "${CLAUDE_PLUGIN_ROOT}/server/packs.mjs" status
```

- It reads this computer's pack settings and data only: it changes nothing and sends nothing.
- `off` and `config <key>=<value>` are the user's own decision. They ask for a code from a dialog in the user's own terminal and refuse to run from here: don't run them. If the user typed one, tell them to run `npx -y agent-daemon-memory@3.6.0-beta.1 packs off` or `npx -y agent-daemon-memory@3.6.0-beta.1 packs config <key>=<value>` in their own terminal (the table above lists the keys and the command that turns each off).
- Say plainly what the output says about the session-start lines (can they show here?) and about the data (does it verify?). Don't guess.
- If it fails, show the error and suggest `npx -y agent-daemon-memory@3.6.0-beta.1 doctor` in the user's own terminal.
