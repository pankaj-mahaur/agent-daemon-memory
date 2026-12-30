---
name: remember
description: "Saves a note for agent-daemon memory to use from now on in this project. Use when the user types /agent-daemon-memory:remember <what to remember>."
argument-hint: "<what to remember>"
disable-model-invocation: true
---
# agent-daemon memory: remember

The user typed /agent-daemon-memory:remember followed by the words to remember.

agent-daemon memory's prompt hook saves those words as the prompt is sent, and shows the user a "Learned …" line. The note is in use in this project from then on; nothing has to be approved.

- When the hook ran, this turn's context has a line from agent-daemon memory about the note: pass on what it says in one short line (saved, or why nothing was saved), then carry on with anything else the user asked.
- If there is no such line, capture isn't running here: tell the user nothing was saved (they saw no "Learned …" line), and that `npx -y agent-daemon-memory@3.6.0-beta.2 doctor` in their own terminal shows why.
- Don't record or save the note again with a memory tool or a file: the hook saved it once, and a second copy only adds noise.
