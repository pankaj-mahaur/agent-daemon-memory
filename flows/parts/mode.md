## Work mode (first, before anything else)

Default for this preset: {{mode-default}}. {{mode-rule}}

The facts block has two rows computed in code from the session's work mode (the same read the `memory_mode` tool answers from), this preset's default and the stricter-wins rule: `work-mode:` (the session's mode and its source) and `work-mode-line:`. Your reply's first line is the `work-mode-line:` text after the colon, word for word. If there is a `work-mode-suggest:` row, add one line saying so; the suggestion is not applied.

- Act only on a mode the user set (`source=user`: their command or their own tool call). A mode noticed in a prompt (`source=detected`) is only the suggestion.
- The stricter mode wins: {{mode-order}}. A default never loosens a mode the user set, and a mode the user set never loosens a default.
- One-word override: when the arguments start with `mode:<name>`, apply that mode to this run only, as the user's own word and never looser than the line above, and say so in the first line ("this run's override"). Do not save it and do not call the mode command or tool to set it: it ends with the run, and the next run starts from the session's mode and the default again.
- Together: {{mode-combined}}.
- Without the rows (the block is off or errored): call `memory_mode` (get) here in the main thread; if it is missing, run on the default above. Either way the first line says the session's mode was not read.
- Workflow agents never read the mode. Pass the final modes to the workflow as its `mode` argument (a list of mode names).
- {{mode-hard-rule}}
