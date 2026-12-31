---
name: mode
description: "Shows or sets the work mode for this session (auto, read-only, part-by-part, nonstop, loop, parallel, commit-each, ship). Use when the user types /agent-daemon-memory:mode [name|off]."
argument-hint: "[name|off]"
disable-model-invocation: true
---
# agent-daemon memory: mode

The user typed /agent-daemon-memory:mode, maybe followed by one or more mode names, or `off`.

agent-daemon memory's prompt hook already set or read the mode and shows the user a line "agent-daemon memory: work mode …". This turn's context names the mode and its rules.

- Say in one line which mode you are working in now and what it means (and, when the context says so, that the name they typed is not a mode), then carry on with anything else the user asked.
- A mode never grants permission to commit, push, deploy, delete or spend: name each such action, as always.
- If there is no such line, the hook isn't running here: call the memory_mode tool instead (get, or set). The tool only tightens: it sets read-only or part-by-part, and refuses nonstop, loop, parallel, commit-each, ship and `off` over a mode the user set. If the user asked for one of those, say so and tell them to type the mode command in a host where the prompt hook runs. Suggest `npx -y agent-daemon-memory@3.6.0-beta.4 doctor` in the user's own terminal.
