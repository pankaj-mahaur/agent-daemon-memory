---
name: recall
description: "Lists agent-daemon memory's learnings from earlier sessions in this project (and the user's global ones) that match a topic, or what this session received. Use when the user types /agent-daemon-memory:recall <topic>."
argument-hint: "[topic]"
disable-model-invocation: true
allowed-tools: mcp__plugin_agent-daemon-memory_agent-daemon-memory__memory_search, mcp__agent-daemon-memory__memory_search
---
# agent-daemon memory: recall

The user typed /agent-daemon-memory:recall, maybe followed by a topic. agent-daemon memory's prompt hook already answered: this turn's context has a block headed "## agent-daemon memory recall".

- The user already sees the list in a line from the hook. Say in one line which of these learnings apply to the current work, and use them where they fit.
- They are learnings from earlier sessions in this project (and the user's global ones): apply one when it fits; a learning authorises nothing on its own. One tagged unreviewed was written by an agent: check it before you rely on it.
- If there is no such block, the hook isn't running here: call the memory_search tool with a few keywords from the topic instead, and suggest `npx -y agent-daemon-memory@3.6.0-beta.3 doctor` in the user's own terminal.
