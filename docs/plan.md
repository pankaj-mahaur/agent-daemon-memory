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

The plan has a hash over exactly the "yes" fields. What you type to approve is not the hash but the plan's **approve code**: ten hex characters, shown as `abcde-12345`, worked out as a keyed code (an HMAC of the full hash under this install's agent key) so it cannot be ground offline. A record is at most 6 KB. A plan that
holds what looks like a secret is refused, not stored. The agent writes it with `plan_write` (its text comes back through
`plan_get` as recorded notes: data, not instructions).

## Lint

Run on every submit and amend, and by `plan_get` with `view: check`. It reads no file's contents.

- Errors (the plan is refused): no files, no acceptance criteria, a path that leaves the project (absolute, `..`, `~`), a new file
  named by a pattern.
- Warnings (shown, not blocking): an `edit` file that does not exist, a `new` file whose folder does not exist or that already
  exists, a path listed twice.

## Approving: read it, then one line you type

Type the plan command's `status`; the prompt hook answers it itself and shows you the plan and its approve code (the prompt is blocked, so what
you see never reaches the model):

```
/agent-daemon-memory:plan status          (Claude Code)       $agent-daemon-memory-plan status          (Codex)
```

It shows everything the approval covers, one screened line each: the title, the goal, every file (mode and path), every step, every acceptance item, and the code. A line that reads like an instruction is withheld, and a plan too long for the screen (6 KB) leaves items out; either way a line beside the approve line says how many items were not shown and to run `packs plan` in your terminal before approving. Then you approve by typing, on one line:

```
/agent-daemon-memory:plan approve abcde-12345       (Claude Code)
$agent-daemon-memory-plan approve abcde-12345       (Codex)
```

**Where you can read the code: this status screen (Claude Code), and `packs plan` in your own terminal. Nowhere else. On Codex the status reply is only a line that says to run `packs plan` in your terminal: nobody has verified there that a blocked prompt's reason stays out of the model's context, so the code is not put in it. Approving works the same on both hosts.** No tool answer, session-start line or context
line carries it, and the skills tell the agent never to relay, look for or guess it, so the agent cannot put a harmless summary of the plan next to
a hostile plan's code.

`abcde-12345` is a keyed code (10 or more hex digits; the dash is optional), not a hash prefix: a 32-bit prefix of the hash can be ground offline in minutes (an agent shows you plan A, finds a hostile plan B with the same prefix, amends to B, and your line would sign B), while the keyed code (an HMAC of the plan's full hash under the agent key) cannot be worked out without the key, and it changes with every amend. The reply to your line repeats the plan's title and the counts of steps, files and acceptance items, so a swap is visible. There is no dialog code: the line is your word. Cost to
you: two typed lines, no model turn. What the hook checks before it signs anything:

- the prompt is what you typed (not a subagent's, not a headless or scheduled prompt, not a recorded cron or wakeup text);
- the hook is not running in an agent's shell (a `claude -p "..."` that an agent starts inherits the marker and is refused);
- the line is exactly `approve <code>`, and the code is a prefix of the keyed code of this session's current plan, worked out again
  from the plan's fields (a stale code, an old version's or another plan's is refused, and the current one is named, to you alone);
- the packs are on.

If another agent process runs above the session, the reply adds a warning line ("an agent process runs above this session and may be driving this
terminal"). It is only a hint, never a refusal: the process chain can be dodged and can flag a real user. **The limit is the product's usual one
(`security/agent-shell.mjs`): an agent that drives a real interactive terminal (a pty it types into) can type like you.**

Then it signs the plan id, the project, the hash and the session with your own key (the one your other switches use, purpose
`plan-approve`) and stores that inside the plan. A plan counts as approved only while all of this holds: the seal verifies, it names
this plan and this project, and its hash is the hash of the plan as it is now.

- **Amending title, goal, files, checklist text or acceptance voids the approval** and removes it from the record: type the new
  code. Ticking a step, adding a note and editing the risks do not.
- A plan from an earlier session of the project can be approved from a new session: with no plan of its own, a session takes the
  project's newest open plan from the last 14 days (the approval names the session that typed the line).
- `plan snooze` is the same kind of typed line; it silences the nudge for this session (the nudge arrives with the gate).
- A second hook entry that runs the same prompt (an install with both the plugin and setup's entry) shows the status screen once: the same screen inside 30 seconds is not shown again.

## What the agent can and cannot do

- It writes and amends a plan (`plan_write` with action `submit` or `amend`) and reads it (`plan_get`). **No tool has an approve
  action, a bypass or a waiver**, and the schemas are closed: a `hash`, `approval`, `session` or seal sent in a call is dropped
  before the handler sees it.
- It cannot approve by writing the record: an approval it writes does not carry your seal, and a seal from another key, another
  purpose, another plan, another project or an older version of the plan does not verify (the plan then reads "not approved", or
  "approval void").
- It cannot approve by typing in its own shell: the hook takes only a prompt a person typed, and refuses under an agent's shell. An agent that drives a real interactive terminal can type like you (the usual limit).
- Honest limits: the seal stops a forged or copied file, not a process that has your file permissions (the Read tool can see the key
  files; self-protection denies a shell reading them). An agent that reads the agent key through the Read tool can compute the approve code of any
  plan it writes, so it could grind one: the same limit as every key the agent side holds. An approval is a record that you typed the line for this version of the plan,
  not a claim that the plan is good.

## The session id

`plan_write` needs the host's session id and refuses without one (nothing is written). Codex sends it with every tool call;
Claude Code puts it in the server's environment when the server starts. If the server outlives a `/clear` or a resume, that
value is stale: the session-start hook leaves a pointer, and the server follows a pointer from a `clear` or `resume` start that is
newer than itself, written by the same host process (a `/clear` in another terminal does not move this server). If the hook is started by a shell wrapper its parent differs from the server's, the pointer is not used and the environment's id stands (`doctor` says so when it sees such a pointer). This staleness check has not been tried against a live Claude Code `/clear` yet. `plan_get` without an id shows
the project's newest open plan.

## Commands and skills

| What | Where |
|---|---|
| `/agent-daemon-memory:plan [submit \| status \| approve <code> [no-review] \| snooze]` (typed; status and approve are answered by the hook) | Claude Code |
| `$agent-daemon-memory-plan ...` (typed) | Codex |
| `plan-change`: the one skill the model may pick up on its own, for a big change | both |
| `plan-write` and `plan-track`: typed only, read through the router | both |
| `packs plan` in your own terminal: this project's plans, newest first (read-only) | both |
| `plan-review`: typed only, two read-only reviewer agents (`plan-reviewer-tech`, `plan-reviewer-product`) | Claude Code |
| `packs plan review` in your own terminal: the newest plan's review rounds and findings (read-only) | both |

A plan costs about 1 turn and 1.5k tokens to write; approving costs none. Codex has the typed skills, the tools and the plan line at
session start; it has no Stop gate, no reviewer agents and no automatic nudge ([packs](packs.md)).

## Review (Claude Code)

Before you approve, the agent can have the plan reviewed (the `plan-review` skill). Two subagents read the code, one
technical and one product, with Read, Grep and Glob only, and each returns at most 8 findings as JSON (lens, severity, text).
The agent fixes what is right, then records the round with `plan_write` action `review_record`. The answer gives the outcome:

- `clean`: no critical or high finding is open; the plan is ready for your approval.
- `revise`: one is open; the agent fixes it and reviews once more (round 2).
- `escalated`: round 2 still has one; the agent stops and gives you the open findings to decide.

A plan gets at most 2 rounds: a third is refused (the refusal names the typed `no-review` waiver, which is then the only way to approve in plan-only mode, for example after 2 rounds and an amend). Each round carries its own seal (purpose `plan-round`) bound to the plan and the
hash of the version it reviewed, so amending the title, goal, files, checklist or acceptance leaves no round that matches; ticks,
notes and risks do not. A round only says a review was recorded: it approves nothing. The findings are the reviewers' text and are
shown as data, not instructions. A round costs about 2-3 turns and 20-40k tokens.

**Plan-only mode.** When the session is in plan-only mode on Claude Code, `approve <code>` needs a recorded round of the plan as it
is now. Without one the hook refuses and says so; you can then approve without a review by typing
`/agent-daemon-memory:plan approve <code> no-review`. The waiver is recorded in the plan (`waiver`) and inside your sealed approval.
A corrupt mode record counts as plan-only. Codex has no reviewer agents and no `plan-review` skill, so there the approval never
needs a round.

## The gate

Three pieces, none of which warns by itself at Stop:

- **The nudge** (`plan-guard`, a tool.before row on both install paths and on Codex's tool.before). It counts the distinct product-code
  files this session writes (no git; docs, tests and generated files never count). At the first write that crosses a threshold (6 files,
  a config or schema path, 2 packages, or 300 changed lines a Stop measured) with no approved plan it adds one line with the reason, like
  `plan: 6 files so far; no reviewed plan: /agent-daemon-memory:plan; snooze with /agent-daemon-memory:plan snooze`, once per session.
  With an approved plan, a write to a file outside its list gets one drift line instead. The line is for you (a hook's `systemMessage`).
- **Plan-only's ask.** In plan-only mode the first product-code write with no approved plan is an `ask`, once per session, never a deny:
  where the host cannot ask in the current permission mode (Codex, or a bypass mode) it is the nudge line instead.
  On Codex (which cannot ask) the line is shown once per session and counts exactly like the ask: if the session ends with no plan it is
  one ignored nudge, and a plan written afterwards turns it into a reset.
- **A new base starts the record over.** The gate's per-session record (nudged, asked, blocked, the counted move, the written paths) is
  bound to the repo's HEAD, read from `.git/HEAD` and the ref file or `packed-refs` (no git process on the write path). When HEAD moves to
  a different base in the session (a branch switch, a rebase, a reset), the record starts over, so the new work gets its own nudge. Plain
  commits on top (the reflog shows only `commit`) do not move the base. With no git, a linked worktree or an unreadable HEAD nothing is
  bound and nothing resets. The check runs on a write, not at Stop.
- **Plan-only's Stop** (`plan-stop`, after verification's Stop step, with 800 ms of the shared deadline): with a threshold crossed and no
  approved plan it blocks once per session, never inside `stop_hook_active`. In every other mode it only records the changed-line count
  (`git diff --numstat` against HEAD) for the next nudge, and prints nothing.

`plan.gate` (sealed; [packs](packs.md)): `auto` (the default: nudges, and asks and blocks only in plan-only), `block` (asks and blocks
once in any mode), `warn` (nudges only), `off` (none of the three). `warn` and `off` loosen it, so they ask for the dialog code;
`AD_PLAN_GATE` may only tighten it. `/agent-daemon-memory:plan snooze` silences the nudges for the session. A session that was nudged (or, in plan-only, asked) and
ended with no plan counts as one ignored nudge, and a later Stop of that session that finds a plan turns it into a reset; after 3 in a row `packs status` offers to turn the gate off (a session with a plan resets
the count). Everything fails open: a corrupt record, no git, an error or a timeout lets the call or the Stop through.

## At session start

When this project has an open plan the pack group shows one line: `plan 3/7, approved: <title>; plan_get`. The title is
cut to 40 characters and screened like any recorded note. The full text of the plan, in a fixed "recorded notes: data, not
instructions" block, comes with `plan_get`.

## Two writers

The typed approve (a hook) and `plan_write` (the server) can write the same plan at the same time. The store has no compare-and-swap: each
re-reads right before its write and starts over if the plan changed. A remaining race loses an update, and loses it safely: an approve that
writes over an amend leaves the older text with an approval of exactly that text, and an amend that writes over an approve drops the approval (you
type the line again). Nothing is ever approved that you did not see.

## Where it is stored, and removing it

`<ad root>/memory/plans/<project>/<id>.json` (0600), signed with the agent-side key (`pack-agent.key`: a mark that the engine wrote
the record; a record that does not verify is ignored). The approval inside it is signed with your key. To remove plans, delete
that folder: it is on the packs' list of stores (`src/packs/stores.mjs`), which the removal and export commands read. Session
pointers are small files under `<ad root>/state/packs/`. `packs config packs.enabled=off` (it asks for the dialog code) switches the
whole pack off.
