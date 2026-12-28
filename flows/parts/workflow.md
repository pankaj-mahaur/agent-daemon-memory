### Running the steps

The workflow `{{f}}:{{script}}` is started by this preset only, after the run's setup. Make the setup yourself, without asking: it adds snapshot refs (and a worktree, for a preset that has one) and changes none of the user's files.

1. `{{init-cmd}}` prints the run id, the paths and the exact git lines.
2. Run its lines `copyIndex`, `add`, `writeTree`, `commit` and `ref` in that order, with `<TREE>` and `<BASE>` filled in from the outputs. Then `{{state-cmd}} base --run <run-id> --sha <BASE>`.
3. For a preset with a workspace, run the `worktree` line and make the `meta` folder. Then `{{state-cmd}} pointer --run <run-id>`, with `--part <folder>` for each part's worktree.
4. `{{state-cmd}} canary --run <run-id>` prints the `canary` path.

A run with nothing to apply (a critique, a planning stage) ends with `{{state-cmd}} end --run <run-id>`.

If a line fails, end the run with its error in one line. Never pick the paths yourself, and never start the workflow without `root`, `meta` and `base` from this setup.

Start it with `args`, one flat object with exactly these keys and no others (the `{{f}}:` workflow is called with the Workflow tool, never with Skill):

```flows-args
{{args-keys}}
```

{{args-docs}}

`pointerCheck` is exactly `{{pointer-check-cmd}}`. The script computes each agent's model and effort from its own constants and passes `agentType` for every agent.

If workflows are off or the host doesn't run the workflow, run the same steps yourself: at most 3 rounds, the round count in every brief, each agent spawned as `{{f}}:<role>` with the model and effort from your `tier` row.
