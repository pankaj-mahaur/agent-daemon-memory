### Snapshot and workspace (after the approval)

The run works in its own git worktree under `.claude/worktrees/flows-<run-id>`, made from a snapshot of the user's current state (tracked and untracked files, not ignored ones). The user's tree, index and stash stay untouched until Apply. A guard screens the run agents' edits and shell lines outside the workspace; it is screening, not a sandbox, and a leak check compares the user's side before Apply. The checks run once in the workspace as the baseline.

This step changes the repository's own setup (it adds `.claude/worktrees/` to `.git/info/exclude` and creates the worktree), so it needs the user's yes from the approval. With nobody to answer (a headless `-p` run, or any run where the approval can't be asked), say so plainly: the run needs the user's approval of the workspace step and has not started; then stop. Don't skip the step, don't pick the workspace paths yourself and don't start the workflow without them.
