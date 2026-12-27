---
name: spec-to-ship
description: "Use when a rough idea or approved requirements must be taken all the way to a release, or a half-finished feature resumed at the right stage. Each stage leaves a file and stops for you."
argument-hint: "[idea, or path of an existing stage file]"
---
# Spec to ship

A route, not a method. Each stage belongs to another item or step, reads the file the last one left and writes its own.

## When to use

- An idea must go all the way to a shipped change over more than one sitting.
- Some stages are done (a requirements document exists, say) and the route should continue from there.

## Not for

- Releasing a branch that is already finished. Use the release step alone.
- Writing only a plan.
- A one-file fix, a rename or one small added property.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | full, or fast |
| scope | project |
| roles | none |
| gate | plan, part, per-action |
| isolation | none |

1. Find the entry stage: the one the user names, else the one right after the latest stage whose file exists (build repeats while slices remain), else assess. Check only that its input exists; if not, stop and name it. Files of earlier stages are not required here: list those stages as not run.
2. Pick the size. Fast is for small work: it skips requirements and issues, so prepare reads the decision list (or the assessment) and build takes its slices from the plan's execution order. Say which stages you skip and why.
3. Run one stage through the item named for it. If that item is not installed, say so and agree how the stage is done; do not improvise it silently.

| Stage | Done by | Reads | Writes | Stops when |
|---|---|---|---|---|
| assess | assess | the idea | assessment | the verdict is not go |
| settle | grill | assessment | decision list | a choice is open and blocks scope |
| require | write-prd | decisions | requirements | not approved |
| slice | prd-to-issues | requirements | issues | a slice cannot be tested alone |
| prepare | this route | issues or requirements | plan and design docs | not approved |
| build | iterate, per slice | one slice and the docs | completion record | the slice check fails |
| review | final-review | the diff and records | review report | a blocking finding |
| release | ship-it | review report | release note | the review report is missing |

Where the item for a stage gives its result only in the conversation, the route saves it as that stage's file in the feature folder.

4. For the prepare stage, follow the reference.

| File | Read when: |
|---|---|
| references/prep-docs.md | the prepare stage starts or one of its documents changes |

5. After the stage, list the file written, open questions and the next command for the user to type. Then end the turn. A general "go ahead" covers the current stage only.
6. Keep every stage file in one feature folder under version control, unless the item that writes it has its own place. Note each path at the top of the plan so a later session can resume.

## Stops

- The file a stage reads is missing.
- The next stage has not been asked for.
- The design shows a gap in the requirements: offer to go back to them.
- The review report is missing: nothing is released.

## Done means

- Each stage run has its file, and each stage skipped is named with a reason.
- The release note exists, or the run stopped at a named stage.
- A lesson about the route was handed to wrap-up.

Check: open each path listed in the plan. A path that does not open means that stage is not done.

## Failure modes

- A stage is skipped because the answer seemed obvious, and nobody can tell later.
- The route redoes a stage itself in a shorter form, and the checks of the real stage never run.
- Resuming from memory when the stage files say something else.
