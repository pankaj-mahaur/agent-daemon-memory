### Size-up (you, no agent)

Name the files likely touched, the risk and the check commands, and read the data block. Pick a depth:

- **chat**: one file, obvious change. That is still the user's tree, so edit nothing yet. Ask once, with the host's question tool: **Run in a workspace** (recommended: light depth, then Apply) or **Edit my tree directly**. Say in the question that the second edits their files now, with no workspace, no Apply step and no undo point beyond `git diff`. Edit in place only when they pick it there; the size of the task is never that choice. With nobody to answer (a headless `-p` run), or any other reply, say the run needs their choice and has not started, then stop. After an in-place edit, check the change the way `/{{f}}:prove` does.
- **light**: no validator, at most 2 rounds.
- **full**: every step below.
- **too big**: say "split it and run `/{{f}}:build` per part" and stop.

Refuse, with the reason in one line, when the data block shows `git: none`, `git: unborn`, or a `state` other than `ok` (merge, rebase, cherry-pick, unmerged, sparse). A dirty tree is fine: the run works from a snapshot of it. If `worktrees-ignored: no`, ask before adding the line `.claude/worktrees/` to `.git/info/exclude`; without a yes there is no run.
