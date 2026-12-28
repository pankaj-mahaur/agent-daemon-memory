---
name: evolve
description: "Propose an improved copy of one of your own skills from its flows evidence; the original stays as it is. Typed only: /flow:evolve <skill>."
argument-hint: "<skill>"
disable-model-invocation: true
---
# /flow:evolve

Skill: $ARGUMENTS (none: take the user's own skill this session used most and say which; none used, end with the usage line)

1. Call the memory server's `flow_runs` tool with `skill` set to the name and show its lines. With no finished run, end with "no evidence yet". Without the tool, end with "the memory plugin's flows tools are off".
2. Read the skill's SKILL.md from the user's own skills folder (the project's `.claude/skills` or the user-level one). Never a plugin's skill: refuse a name with a `:` in it.
3. Draft an improved SKILL.md that answers the evidence: the accepted lessons and the runs that stopped or were dropped. Keep its purpose, frontmatter and length close to the original; add nothing the evidence doesn't support.
4. Call `flow_evolve` with the skill's name and the whole draft as `draft`, and show its line.

Write no skill folder yourself, edit no SKILL.md, and never accept the proposal. Say one line:

```print
Proposed a new copy; your skill stays as it is. To read it when you like: agent-daemon-memory review
```
