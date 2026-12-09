### Running the steps

The workflow `{{f}}:{{script}}` is started by this preset only, after the run's setup: the approval and the snapshot (and the workspace, for a preset that makes one). Its `root`, `meta` and `base` exist only after that setup, which needs the user's yes because it changes the repository's own setup (an exclude line, a worktree, snapshot refs). With nobody to answer (a headless `-p` run), do not call the workflow: say which approval is missing and stop.

Start it with `args`, one flat object with exactly these keys and no others (the `{{f}}:` workflow is called with the Workflow tool, never with Skill):

```flows-args
{{args-keys}}
```

{{args-docs}}

`pointerCheck` is exactly `{{pointer-check-cmd}}`. The script computes each agent's model and effort from its own constants and passes `agentType` for every agent.

If workflows are off or the user declines the workflow, run the same steps yourself: at most 3 rounds, the round count in every brief, each agent spawned as `{{f}}:<role>` with the model and effort from your `tier` row.
