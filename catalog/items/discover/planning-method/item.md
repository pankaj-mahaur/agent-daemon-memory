---
name: planning-method
description: "Use when you need a plan for a feature, refactor or migration before coding: which step comes first, how to break the work up, and which steps can run side by side."
---
# Planning method

A plan lists, in order, the moves that take the code from how it is today to the intended result, each clear enough to carry out without solving the whole problem again. A design document says what and why; the plan says in which order and how each move is proved.

## Not for

- Finding holes and risks in a plan already written: run a plan review loop.
- Only a fill-in plan form: use a plan file or short plan template.

## When to plan and when not

Plan when any of these holds:

- more than two or three files change
- the work crosses layers, such as interface, backend and a data migration
- the order of changes matters
- it needs more than one session or pull request
- losing the context halfway would mean redoing work

Do not plan:

- a rename, typo or version bump
- a pattern this project has repeated many times: follow it
- work you cannot describe yet: run a time-boxed experiment first
- an outage: restore service, then plan the real fix
- one pull request with a couple of actions, or when the user asks to just build it

## Five steps

### 1. Target state

One to three sentences: what the system will do that it does not do now, what a user sees differently, which requirement it meets. Outcome only. If a sentence names a class or a library, it is implementation and belongs in a step.

### 2. Survey what exists

- The files in the change path, their conventions and tests.
- Shared helpers to reuse, and one similar feature whose shape you can copy.
- The state of database migrations, if the schema changes.
- Repository, remote, {default branch}, and whether a hosting command-line tool is signed in.

Skipping this is how a plan ends up rebuilding something or fighting the existing structure.

### 3. Break into steps

Each step must be testable alone and committable alone: {test command} passes and the application runs, even if the new feature stays hidden.

- Order by dependency. Among independent steps, do the riskiest first.
- Size for one-sitting review: under 400 changed lines, better under 200. Split anything larger.
- A build spread over several sessions usually has 3 to 12 steps.
- Default order: data model, backend logic, API surface, interface wiring, then polish (styling, loading and error states). Building the screen first tends to get thrown away when the data model lands.
- Want to see the whole path run early? Add step 0, a spike of one or two hours. Delete its code and plan from what it showed.
- Right grain: one behaviour with its test cases named. "Implement the backend" is too vague; import-by-import pseudocode is too fine.

Each detailed step records:

| Field | Content |
|---|---|
| Produces | what exists afterwards |
| Files | the files it owns |
| Depends on | earlier steps |
| Tests and check | the cases, and the command that proves them |
| Exit criteria | when it is finished |
| Roll back | how to undo it |
| Effort | how much care the step needs: more for interface choices, less for routine edits |

### 4. Risks and unknowns

Next to a step, note how it might fail, which belief behind it is still unchecked, and whether something you do not control could hold it up. Settle a large doubt with a small trial before later work rests on it.

### 5. Checkpoints

Put a checkpoint wherever a wrong direction would be costly to carry further: once the hardest part works, once stored data has its new shape, and ahead of anything that cannot be undone. Say what to look at there, then decide whether the remaining steps still make sense.

Keep two short lists beside the steps: what is deliberately left for later, and what is still undecided.

On long work, spell out only the next few days. Give each later step one line, label it as not yet planned, and work it out at the checkpoint before it begins.

## Briefing a step

When someone else will carry out a step, write it so it can be read alone: what it is for, where to look, what has been settled, how to prove it works and what must not break on the way.

## Dependencies and parallel work

For each step, name what it waits for. Steps can run side by side when they touch different files and neither needs what the other makes. Watch for quiet overlaps such as a lockfile, a schema or a route list. Run the checks again after combining them.

## Reviewing the plan

Ask someone who did not write the plan to look for holes before work starts: a result nothing produces, a wrong order, steps claimed to be separate that are not, a step with no proof or no way back, one too large or too vague to start. Repair whatever would sink the work.

## Changing a plan

Change the plan openly, with a line saying what moved and why. An outdated plan that still looks current misleads whoever reads it next.

With version control and a hosting tool, give each step its own branch, pull request and CI run. Without them, edit in place and keep the same order and checks.

## Plan lifecycle

| Stage | Reads and writes |
|---|---|
| Draft | a new file in the plan folder |
| Reviewed | findings applied to that file |
| Approved | its status line |
| Tracked | the status of each step |
| Part records | a completion note per finished part |
| Archived | the file moves out of the active folder |

Ask once where the plan folder is, and save the answer only with consent. Look for an existing plan on the same subject before creating one.

## Plan is ready when

- every detailed step has a check command; later one-line steps are marked as not yet planned and get theirs at the checkpoint before they start
- parallel parts own no file in common
- every decision points to research or an experiment
- every unknown has a spike
- Out of scope is listed
- checkpoints exist

A vague plan must fail this list on lines you can name.

## Schema map

If plans are also kept in a tool, copy what the written plan says into whatever fields that tool offers. Do not invent content to fill a field, and keep anything with no matching field in the written plan.

## Common mistakes

- Planning weeks ahead in detail that the first checkpoint invalidates.
- Scope growing while you plan: move it to Out of scope.
- Describing the implementation in the target state.
- No checkpoint, so the wrong turn shows only at the end.

## Execution discipline

Follow the order, even when a later step looks more interesting. Commit at each step boundary so history can be reviewed and bisected. When a step takes about twice as long as expected, or the code turns out different from the survey, stop and update the plan first. At a checkpoint, really stop.
