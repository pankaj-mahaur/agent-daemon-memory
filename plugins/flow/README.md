# agent-daemon-memory flows

Typed presets for Claude Code: `/flow:build`, `/flow:iterate`, `/flow:critique`, `/flow:parallel`, `/flow:fix`, `/flow:project`. A run works in its own git worktree under `.claude/worktrees/`, made from a snapshot of your current state; a run you typed goes to its end without a question and applies its result when the checks pass. Apply takes an undo point, writes per file (checked right before each write), skips files you changed meanwhile, leaves out files that git, a hook runner, an agent, an editor or your shell would run by itself (hooks, `.claude/settings.json`, `.mcp.json`, `.env` and similar) and lists both. Undo it with `/flow:undo`.

Version 3.6.0-beta.4. It needs the agent-daemon memory plugin (agent-daemon-memory), which Claude Code installs with it.

```
/plugin marketplace add pankaj-mahaur/agent-daemon-memory
/plugin install flow@agent-daemon
```

## Needs

- Claude Code 2.1.314 or later (the plugin's hooks use exec form; below it every edit or shell call shows a hook error).
- git 2.31 or later, a repository with a first commit, and `.claude/worktrees` git-ignored (the preset adds the line to `.git/info/exclude` and says so).
- Windows: Git Bash (all run agents use the Bash tool).

## The run guard

While a run is live in your session, a PreToolUse hook screens every subagent call: edits outside the run's workspace are denied; shell lines must be anchored to the run's root (`git -C "<root>" …` for git, `cd "<root>" && …` for the rest); git is limited to read-only subcommands and the run's own snapshot lines. Outside a run it does nothing.

It is screening, not a sandbox: reads (Read, Grep, Glob) are not screened, a program a check runs can still write anywhere you can, and the `flows context` injection at a preset's start runs without PreToolUse (no hook sees it). The leak check at the end of every run compares your repository with its state at the start and lists anything that changed, by you or the run.

## Allow rules

`node "<plugin>/server/flows.mjs" status --allow --project <your repo>` prints narrow rules to paste into `.claude/settings.local.json`: the run's git lines in `git -C` form, one `Workflow(flow:<preset>-run)` rule per preset and, in default mode, one Edit/Write pair for `.claude/worktrees`. The rules also cover the run-state lines and `flows-apply`, so a run doesn't stop at its last step; leave the `flows-apply` rule out if you want your host to ask before each Apply.

## Known limits

- Git for Windows: with `core.symlinks=false` a link is a plain file holding its target; the snapshot keeps it as a link. With `core.filemode=false` a run's `chmod` isn't seen, so its changes carry no mode changes there.
- macOS with Claude Code's sandbox: the sandbox blocks writes to `.git/config` and `.git/hooks`; no run line writes either.
- Ignored files, `.env` included, are never copied, changed or deleted.

MIT licensed; see LICENSE and NOTICE.
