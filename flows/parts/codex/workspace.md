### Snapshot and workspace

The run works in its own git worktree under `.claude/worktrees/flows-<run-id>`, made from a snapshot of the user's current state (tracked and untracked files, not ignored ones). The user's tree, index and stash stay untouched until Apply. **On Codex this workspace is unguarded**: no hook screens the agents' edits, so say "unguarded workspace" in the summary and the run table. The leak check still compares the user's side before Apply, and Apply and undo work per file. The checks run once in the workspace as the baseline.

Make it yourself, without asking:

1. `{{init-cmd}}` prints the run id, the paths and the exact git lines.
2. Run its lines `copyIndex`, `add`, `writeTree`, `commit` and `ref` in that order, with `<TREE>` and `<BASE>` filled in from the outputs. Then `{{state-cmd}} base --run <run-id> --sha <BASE>`.
3. Run the `worktree` line and make the `meta` folder. Then `{{state-cmd}} pointer --run <run-id>`, with `--part <folder>` for each part's worktree.

**In place, when the workspace can't be made** (the default `workspace-write` sandbox keeps `.git` read-only, so these lines fail with a read-only or permission error), or when the task text asks for it. Don't retry and don't work around the sandbox:

- First the undo point: `{{inplace-command}} begin --project "$PWD" --own <file>…` with every file the plan touches, new ones included. If it fails, edit nothing and end the run with the reason. Files it prints as `left out` stay untouched and are listed in the summary.
- Then edit those files, and no others, in the user's tree. Say "in place: the sandbox kept .git read-only" in the summary and the run table.
- At the end, instead of the end, Apply and clean-up steps below, run `{{inplace-command}} end --id <id>`. If the checks don't pass, copy the changed files to a temp folder, run `{{inplace-command}} undo --id <id>`, and name that folder. There is no Apply step; `undo` is also how the user takes the change back later.
