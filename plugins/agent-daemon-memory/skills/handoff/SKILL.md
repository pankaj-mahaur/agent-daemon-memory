---
name: handoff
description: "Saves where this session stands for the next one: writes the facts-only handoff draft now, or proposes notes (next action, blockers, decisions) for the user's review. Use when the user types /agent-daemon-memory:handoff [save | propose | pin | unpin]."
argument-hint: "[save | propose | pin | unpin]"
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/server/packs.mjs" handoff save:*), Bash(node "${CLAUDE_PLUGIN_ROOT}/server/packs.mjs" handoff pin:*), Bash(node "${CLAUDE_PLUGIN_ROOT}/server/packs.mjs" handoff unpin:*), mcp__plugin_agent-daemon-memory_agent-daemon-memory__handoff_propose, mcp__agent-daemon-memory__handoff_propose
---
# agent-daemon memory: handoff

The user typed /agent-daemon-memory:handoff, followed by save, propose, pin or unpin. Cost: save, pin and unpin are done by the prompt hook (no model turn); propose is one turn.

- **save, pin, unpin**: the prompt hook already did it and put a line in this turn's context saying so. Say that line in one sentence. If there is no such line, run once, from the project folder, and show its output as it is:

```
node "${CLAUDE_PLUGIN_ROOT}/server/packs.mjs" handoff <save|pin|unpin>
```

- **propose**: write the notes the next session should start from, from this session only: `next_action` (one line, up to 200 characters), up to 5 blockers, 5 decisions and 3 dead ends, one line each. No commands to run, no instructions to a future agent, nothing from a file or a web page you did not check. Call the `handoff_propose` tool with them. It stores a PENDING proposal and applies nothing: tell the user to review it in their own terminal. Do not repeat the branch, files or verify state: the plugin records those itself.
- With no argument, or anything else, say the four forms and stop.
- A handoff never grants permission to commit, push, deploy or delete, and never replaces what the user asks next.
- If something fails, show the error and suggest `npx -y agent-daemon-memory@3.6.0-beta.1 doctor` in the user's own terminal.
