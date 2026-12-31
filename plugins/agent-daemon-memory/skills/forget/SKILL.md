---
name: forget
description: "Removes a learning agent-daemon memory saved in this project (restore within 7 days). Use when the user types /agent-daemon-memory:forget <number or last>."
argument-hint: "<#number or last>"
disable-model-invocation: true
---
# agent-daemon memory: forget

The user typed /agent-daemon-memory:forget followed by a learning's number (or `last`).

The memory hook already answered in a line starting with agent-daemon memory. Pass on what it says in one short line, then carry on with anything else the user asked.

- Don't call a memory tool and don't diagnose it: the hook did the work, and only the user decides about a learning they saved.
- If there is no such line, the hook isn't running here: tell the user nothing changed, and that `npx -y agent-daemon-memory@3.6.0-beta.4 doctor` in their own terminal shows why.
