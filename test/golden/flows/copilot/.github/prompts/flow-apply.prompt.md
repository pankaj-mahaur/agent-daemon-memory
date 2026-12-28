---
name: "flow-apply"
description: "Apply a flows result that was not applied, with the same per-file checks and undo point as a run's own Apply. Typed only: /flow-apply <run-id>. (beta, untested on GitHub Copilot)"
argument-hint: "<run-id> [merge]"
agent: "agent"
---
> Beta, untested on GitHub Copilot: no run in a real GitHub Copilot has checked this yet.

# /flow-apply

Run id: (the text the user typed after the command)

Apply works only on a result that is done or unapplied and whose last snapshot still verifies. A run applies its own result when the checks pass, so this is for one that was left unapplied. The command the user typed is the go-ahead: say in one line why the run did not apply it (its checks, as recorded, or a changed branch), then apply without another question.

Apply takes an undo point first, then writes each changed file only when the file still holds what the run expects, checked right before each write. Files the user changed since the snapshot are skipped and listed, unless the arguments say `merge`; git-ignored paths are never written. When any path is skipped, say "N of M changes skipped; the result may not build" and list the files that depend on them.

The write itself is the plugin's apply script, run by you, never by an agent: `<flows-cli> apply <run-id> --unproved`, with `--merge` added for `merge`. `--unproved` is only for this typed command: it takes a result whose checks did not pass. No run id: apply nothing and list the unapplied runs.

Apply never writes a path with a `.git` component, a submodule entry, or a link whose target is absolute, climbs with `..` after a folder name, or lands outside the tree: they are skipped and listed. Files from a fixed list that sets what git, a hook runner, an agent, an editor or the shell runs by itself are left out too and printed as `leftOut`: hook folders (`.husky`, `.githooks`, the one `core.hooksPath` names) and hook runners' configs, `.gitmodules`, `.gitattributes`, `.env*`, agent settings (`.claude/settings*.json`, `.claude/hooks`, `.mcp.json` and the other agents' own), `.vscode/tasks.json`, `.devcontainer`, `.mise.toml`. The rest is applied; name the files in `runnable` (package scripts, build files, CI) first. List the ones left out with the workspace's path, so the user can copy them over by hand.
