---
name: "flow-retro"
description: "A short retro for this session: the corrections you typed and at most one repeated lesson. Typed only: /flow-retro. (beta, untested on GitHub Copilot)"
agent: "agent"
---
> Beta, untested on GitHub Copilot: no run in a real GitHub Copilot has checked this yet.

# /flow-retro

Count the corrections the user typed in this session; the memory plugin saves them, not you. Say one line:

```print
Corrections you typed this session: N, saved to memory.
```

Add at most one lesson, only when it matches a correction the user has made more than once. Write no ready-to-type remember lines, and save nothing yourself.
