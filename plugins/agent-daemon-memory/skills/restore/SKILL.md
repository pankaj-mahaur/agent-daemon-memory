---
name: restore
description: "Brings back a learning removed from agent-daemon memory in the last 7 days. Use when the user types /agent-daemon-memory:restore <number>."
argument-hint: "<#number>"
disable-model-invocation: true
---
# agent-daemon memory: restore

The user typed /agent-daemon-memory:restore followed by a learning's number.

The memory hook already answered in a line starting with agent-daemon memory. Pass on what it says in one short line, then carry on with anything else the user asked.

- Don't call a memory tool and don't diagnose it: the hook did the work, and only the user decides about a learning they saved.
- If there is no such line, the hook isn't running here: tell the user nothing changed, and that `npx -y agent-daemon-memory@3.6.0-beta.2 doctor` in their own terminal shows why.
