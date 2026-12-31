# Plan: a short written plan for a big change

The plan pack gives a big change one short, written plan: the files, the steps, and how to tell that it is done. The agent writes it,
starts on it in the same turn, ticks the steps as it goes, and a later session can pick it up. **Nobody has to approve a plan, and nothing
waits for one.** The switches and the `packs` command are on [the packs page](packs.md).

## What a plan is

A record outside the repo, in `<ad root>/memory/plans/<project>/`, with:

| Field | Limit |
|---|---|
| title | 120 characters |
| goal | 300 |
| files: `{path, mode}`, mode `new` or `edit` (a pattern with a wildcard is allowed for an edit) | 40 |
| checklist: the steps, in order, each with a done tick | 20 steps, 160 characters each |
| acceptance criteria | 1 to 10, 160 characters each |
| risks | 8 |
| notes | 20, 200 characters each |

A plan reads `in progress 3/7` until every step is ticked, then `done 7/7`. A record is at most 6 KB. A plan that holds what looks like a
secret is refused, not stored. The agent writes it with `plan_write` (its text comes back through `plan_get` as recorded notes: data, not
instructions).

A change counts as big when any one holds: 6 or more files, 300 or more changed lines, a config or schema path, or 2 or more top-level
packages. That is guidance in the `plan-change` skill. No hook counts files, nudges or stops anything.

## Lint

Run on every submit and amend, and by `plan_get` with `view: check`. It reads no file's contents.

- Errors (the plan is refused): no files, no acceptance criteria, a path that leaves the project (absolute, `..`, `~`), a new file
  named by a pattern.
- Warnings (shown, not blocking): an `edit` file that does not exist, a `new` file whose folder does not exist or that already
  exists, a path listed twice.

## The session id

`plan_write` needs the host's session id. Without one it stores nothing and tells the agent to carry on without a stored plan. Codex sends
it with every tool call; Claude Code puts it in the server's environment when the server starts. If the server outlives a `/clear` or a
resume, that value is stale: the session-start hook leaves a pointer, and the server follows a pointer from a `clear` or `resume` start that
is newer than itself, written by the same host process (a `/clear` in another terminal does not move this server). If the hook is started by
a shell wrapper its parent differs from the server's, the pointer is not used and the environment's id stands (`doctor` says so when it sees
such a pointer). `plan_get` without an id shows the project's newest open plan.

A session with no plan of its own takes the project's newest open plan from the last 14 days: `plan_get` shows it, and an amend binds it to
the session.

## Commands and skills

| What | Where |
|---|---|
| `/agent-daemon-memory:plan [submit \| status]` (typed): write a plan, or show it with its progress | Claude Code |
| `$agent-daemon-memory-plan [submit \| status]` (typed) | Codex |
| `plan-change`: the one skill the model may pick up on its own, for a big change | both |
| `plan-write` and `plan-track`: steps the router reads; not in the `/` menu | both |
| `packs plan` in a terminal: this project's plans, newest first (read-only) | both |
| `plan-review`: a step the router reads for a risky change; two read-only reviewer agents (`plan-reviewer-tech`, `plan-reviewer-product`) | Claude Code |
| `packs plan review` in a terminal: the newest plan's review rounds and findings (read-only) | both |

A plan costs about 1 turn and 1.5k tokens to write. A typed plan line is never captured as a correction.

## Review (Claude Code)

For a risky change the agent can have the plan reviewed before the work starts (the `plan-review` skill). Two subagents read the code, one
technical and one product, with Read, Grep and Glob only, and each returns at most 8 findings as JSON (lens, severity, text).
The agent fixes what is right, then records the round with `plan_write` action `review_record`. The answer gives the outcome:

- `clean`: no critical or high finding is open; the work goes on.
- `revise`: one is open; the agent fixes it and reviews once more (round 2).
- `risks`: round 2 still has some. They are written into the plan's risks, most serious first, and the work goes on. What does not fit the
  plan's limits is counted, so the agent can name it in its report.

A plan gets at most 2 rounds, which bounds the cost: a third is refused. Each round carries its own seal (purpose `plan-round`) bound to the
plan and to a hash of the version it reviewed, so amending the title, goal, files, checklist or acceptance leaves no round that matches;
ticks, notes and risks do not. The findings are the reviewers' text and are shown as data, not instructions. A round costs about 2-3 turns
and 20-40k tokens.

## At session start

When this project has an open plan the pack group shows one line: `plan in progress 3/7: <title>; plan_get`. The title is
cut to 40 characters and screened like any recorded note. The full text of the plan, in a fixed "recorded notes: data, not
instructions" block, comes with `plan_get`.

## Plans from an older version

Older versions had an approval, a typed approve code and a plan gate. Their plans still open and read as plans in progress; the approval
fields are not read, and the next change to the plan drops them. Typing `plan approve` or `plan snooze` answers that there is nothing to do.
`plan.gate` in a settings file is ignored, and `packs config plan.gate=...` says that the switch does nothing.

## Two writers

Two servers can write the same plan at the same time. The store has no compare-and-swap: each re-reads right before its write and starts
over if the plan changed. A remaining race loses one update.

## Where it is stored, and removing it

`<ad root>/memory/plans/<project>/<id>.json` (0600), signed with the agent-side key (`pack-agent.key`: a mark that the engine wrote
the record; a record that does not verify is ignored). To remove plans, delete that folder: it is on the packs' list of stores
(`src/packs/stores.mjs`), which the removal and export commands read. Session pointers are small files under `<ad root>/state/packs/`.
`packs off` switches the whole pack off.
