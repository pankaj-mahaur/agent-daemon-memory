---
name: remember
description: "Saves a note for agent-daemon memory to recall in later sessions in this project, once the user accepts it in review. Use when the user types /agent-daemon-memory:remember <what to remember>."
argument-hint: "<what to remember>"
disable-model-invocation: true
---
# agent-daemon memory: remember

The user typed /agent-daemon-memory:remember followed by the words to remember.

agent-daemon memory's prompt hook saves those words for review as the prompt is sent, and shows the user a "Saved for review: …" line. A saved note is recalled in later sessions only after the user accepts it by running `npx -y agent-daemon-memory@3.6.0-beta.1 review` in their own terminal.

- When the hook ran, this turn's context has a line from agent-daemon memory about the note: pass on what it says in one short line (saved for review, or why nothing was saved), then carry on with anything else the user asked.
- If there is no such line, capture isn't running here: tell the user nothing was saved (they saw no "Saved for review" line), and that `npx -y agent-daemon-memory@3.6.0-beta.1 doctor` in their own terminal shows why.
- Don't record or save the note again with a memory tool or a file: the hook saved it once, and a second copy would be reviewed twice.
