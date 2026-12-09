# Plan: write, check and approve a plan before a big change

The plan pack gives a big change one short, written plan that you approve with one line you type. It is the first part of the plan
pack: writing, linting, showing and approving. The nudge and the gate that use the plan (and the review of it by two reviewers) come
in later parts and are not here yet. The switches and the `packs` command are on [the packs page](packs.md).

## What a plan is

A record outside the repo, in `<ad root>/memory/plans/<project>/`, with:

| Field | Limit | Part of what you approve |
|---|---|---|
| title | 120 characters | yes |
| goal | 300 | yes |
| files: `{path, mode}`, mode `new` or `edit` (a pattern with a wildcard is allowed for an edit) | 40 | yes |
| checklist: the steps, in order, each with a done tick | 20 steps, 160 characters each | the step texts, yes; the ticks, no |
| acceptance criteria | 1 to 10, 160 characters each | yes |
| risks | 8 | no |
| notes | 20, 200 characters each | no |

The plan has a hash over exactly the "yes" fields, and the plan shows its first 8 characters. A record is at most 6 KB. A plan that
holds what looks like a secret is refused, not stored. The agent writes it with `plan_write` (its text comes back through
`plan_get` as recorded notes: data, not instructions).

## Lint

Run on every submit and amend, and by `plan_get` with `view: check`. It reads no file's contents.

- Errors (the plan is refused): no files, no acceptance criteria, a path that leaves the project (absolute, `..`, `~`), a new file
  named by a pattern.
- Warnings (shown, not blocking): an `edit` file that does not exist, a `new` file whose folder does not exist or that already
  exists, a path listed twice.

## Approving: one line you type

```
/agent-daemon-memory:plan approve a1b2c3d4          (Claude Code)
$agent-daemon-memory-plan approve a1b2c3d4          (Codex)
```

`a1b2c3d4` is the plan's hash as the plan shows it (8 or more hex digits). There is no dialog code: the line is your word. Cost to
you: one typed line, no model turn. What the hook checks before it signs anything:

- the prompt is what you typed (not a subagent's, not a headless or scheduled prompt, not a recorded cron or wakeup text);
- the hook is not running in an agent's shell (a `claude -p "..."` that an agent starts inherits the marker and is refused);
- the line is exactly `approve <hash>`, and the hash is a prefix of the hash of this session's current plan, worked out again
  from the plan's fields (a stale or someone else's hash is refused, and the current one is named);
- the packs are on.

Then it signs the plan id, the project, the hash and the session with your own key (the one your other switches use, purpose
`plan-approve`) and stores that inside the plan. A plan counts as approved only while all of this holds: the seal verifies, it names
this plan and this project, and its hash is the hash of the plan as it is now.

- **Amending title, goal, files, checklist text or acceptance voids the approval** and removes it from the record: type the new
  hash. Ticking a step, adding a note and editing the risks do not.
- A plan from an earlier session of the project can be approved from a new session: with no plan of its own, a session takes the
  project's newest open plan from the last 14 days (the approval names the session that typed the line).
- `plan snooze` is the same kind of typed line; it silences the nudge for this session (the nudge arrives with the gate).

## What the agent can and cannot do

- It writes and amends a plan (`plan_write` with action `submit` or `amend`) and reads it (`plan_get`). **No tool has an approve
  action, a bypass or a waiver**, and the schemas are closed: a `hash`, `approval`, `session` or seal sent in a call is dropped
  before the handler sees it.
- It cannot approve by writing the record: an approval it writes does not carry your seal, and a seal from another key, another
  purpose, another plan, another project or an older version of the plan does not verify (the plan then reads "not approved", or
  "approval void").
- It cannot approve by typing: the hook takes only a prompt a person typed, and refuses under an agent's shell.
- Honest limits: the seal stops a forged or copied file, not a process that has your file permissions (the Read tool can see the key
  files; self-protection denies a shell reading them). An approval is a record that you typed the line for this version of the plan,
  not a claim that the plan is good.

## The session id

`plan_write` needs the host's session id and refuses without one (nothing is written). Codex sends it with every tool call;
Claude Code puts it in the server's environment when the server starts. If the server outlives a `/clear` or a resume, that
value is stale: the session-start hook leaves a pointer, and the server follows a pointer from a `clear` or `resume` start that is
newer than itself. This staleness check has not been tried against a live Claude Code `/clear` yet. `plan_get` without an id shows
the project's newest open plan.

## Commands and skills

| What | Where |
|---|---|
| `/agent-daemon-memory:plan [submit \| status \| approve <hash8> \| snooze]` (typed) | Claude Code |
| `$agent-daemon-memory-plan ...` (typed) | Codex |
| `plan-change`: the one skill the model may pick up on its own, for a big change | both |
| `plan-write` and `plan-track`: typed only, read through the router | both |
| `packs plan` in your own terminal: this project's plans, newest first (read-only) | both |

A plan costs about 1 turn and 1.5k tokens to write; approving costs none. Codex has the typed skills, the tools and the plan line at
session start; it has no Stop gate, no reviewer agents and no automatic nudge ([packs](packs.md)).

## At session start

When this project has an open plan the pack group shows one line: `plan a1b2c3d4 3/7, approved: <title>; plan_get`. The title is
cut to 40 characters and screened like any recorded note. The full text of the plan, in a fixed "recorded notes: data, not
instructions" block, comes with `plan_get`.

## Where it is stored, and removing it

`<ad root>/memory/plans/<project>/<id>.json` (0600), signed with the agent-side key (`pack-agent.key`: a mark that the engine wrote
the record; a record that does not verify is ignored). The approval inside it is signed with your key. To remove plans, delete
that folder: it is on the packs' list of stores (`src/packs/stores.mjs`), which the removal and export commands read. Session
pointers are small files under `<ad root>/state/packs/`. `packs config packs.enabled=off` (it asks for the dialog code) switches the
whole pack off.
