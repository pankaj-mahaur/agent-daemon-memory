### Snapshot and workspace (after the approval)

The run works in its own git worktree under `.claude/worktrees/flows-<run-id>`, made from a snapshot of the user's current state (tracked and untracked files, not ignored ones). The user's tree, index and stash stay untouched until Apply. **On Codex this workspace is unguarded**: no hook screens the agents' edits, so say "unguarded workspace" in the approval and the run table. The leak check still compares the user's side before Apply, and Apply and undo work per file. The checks run once in the workspace as the baseline.

If the workspace can't be made (the default `workspace-write` sandbox keeps `.git` read-only, so the exclude line and `git worktree add` fail with a read-only or permission error), don't retry and don't work around the sandbox: fall back to the in-place workspace below, and say it in one line in the approval and the run table ("in place: the sandbox keeps .git read-only; allow writes to .git, or run with a writable sandbox, to use a separate workspace"). The user's yes to the run is then the yes to in place.

In place is the user's choice, or this fallback: edit the user's tree directly, and before the first edit run `{{inplace-command}} begin --project "$PWD" --own <file>…` with the files the plan owns; undo restores only those files.
