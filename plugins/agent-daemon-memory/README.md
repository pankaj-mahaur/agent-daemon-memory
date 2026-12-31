# agent-daemon memory for Claude Code

Local memory for coding agents: lessons and corrections from past sessions in this project, recalled when they matter. Nothing leaves your computer.

## Install

```
/plugin marketplace add pankaj-mahaur/agent-daemon-memory
/plugin install agent-daemon-memory@agent-daemon
```

Then one step in your own terminal finishes setup. It marks the agent's shell, so the review can tell you from the agent, and adds the check that later runs your rules before a tool call:

```
npx -y agent-daemon-memory@3.6.0-beta.4 setup
```

Until you run it, the plugin says so once a week at session start.

Then, in a project, tell your agent: *set up the agent-daemon-memory plugin*. It shows you a short block for the project's CLAUDE.md that says when to search memory, plan, verify and wrap up, and adds it when you agree. The same sentence updates it; ask it to remove it any time.

## Commands

- `/agent-daemon-memory:remember <text>`: save a note. It is saved for review (you see "Saved for review: …") and recalled only after you accept it.
- `/agent-daemon-memory:recall [topic]`: what this session received from your notes and why, or the ones matching a topic.
- `/agent-daemon-memory:report`: is memory working here: what it captured, what waits for review, what it recalled.

Review and accept notes in your own terminal: `npx -y agent-daemon-memory@3.6.0-beta.4 review`.

## Tools

The agent can search the catalog (`catalog_search`): reviewed procedures, templates, agents and checklists. `memory_search`, `handoff_get` and `catalog_search` are loaded at the start of a session (Claude Code 2.1.285 or later), the other tools when they are needed. A new session also gets a few lines on what is there: how many notes, which checks, which skills. Three switches, read when a session starts:

- `npx -y agent-daemon-memory@3.6.0-beta.4 packs config catalog.serve=off`: no catalog tools.
- `npx -y agent-daemon-memory@3.6.0-beta.4 packs config guide.tools=off`: those three load on request too.
- `npx -y agent-daemon-memory@3.6.0-beta.4 packs config guide.inject=off`: no such lines.

## Requirements

- Claude Code 2.1.314 or later. The plugin's hooks use the exec form; an older Claude Code may ignore their arguments and show a hook error on each prompt.
- Node.js 22.16 or later on your PATH (the plugin uses Node's own SQLite; nothing to build).

## Uninstall

`/plugin uninstall agent-daemon-memory@agent-daemon`, then in your own terminal `npx -y agent-daemon-memory@3.6.0-beta.4 uninstall` (it removes what setup added and keeps anything you changed).

Your notes stay on this computer. Generated from https://github.com/pankaj-mahaur/agent-daemon-memory (version 3.6.0-beta.4); don't edit here.
