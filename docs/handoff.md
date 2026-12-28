# Handoff

The handoff pack leaves the next session a short, checked note about where the last one stopped: the branch, the files that changed, the last verify verdict, the names of failing tests and the open plan step. The next session, in Claude Code or Codex, sees one line of it at start and can ask for the rest. Nothing in it needs you to do anything. The facts are the plugin's own; the agent can add short notes, which are always marked as its own words, not reviewed.

This page covers the record, how it is written, the line at session start and `handoff_get`.

## Writing a draft

A draft needs nothing from you and nothing from a model: it is the facts above, collected by the plugin. Notes the same session wrote in the last 12 hours are carried along.

| Written by | When |
|---|---|
| The Stop hook (Claude Code) | After each turn, when the working tree or the verify result changed since the last draft of this worktree and branch (or there is none). It runs last, even when an earlier Stop step blocked the turn, cannot block anything itself, needs 600 ms of the Stop deadline and makes at most four git calls on it. |
| The PreCompact hook | Before a compaction. |
| `wrapup_brief` | When a wrap-up brief is built. |
| The typed `handoff save` | On request, on Claude Code and on Codex. |

SessionEnd does no git: it only adds the end time to the draft that Stop wrote. A draft is written whole to a temp file and renamed, so a kill keeps the previous one. With the verify state, the draft records the verdict (`green` or `red`, or verify's own word), the command verify recorded, the working-tree it ran on and the number of failing checks. Verify does not keep test names, so the draft records the count; names appear only if a caller supplies them. The open plan step reads empty until the plan pack records one.

`handoff.draft=off` stops the automatic drafts (Stop, PreCompact, brief); a typed `save` is your own request and still writes.

## The typed command

`/agent-daemon-memory:handoff` on Claude Code, `$agent-daemon-memory-handoff` on Codex:

| Argument | What happens |
|---|---|
| `save` | The prompt hook writes the draft now and says so (no model turn). The only way to write one on Codex, which has no Stop hook. |
| `pin`, `unpin` | Keep the latest record past its expiry (at most 3 pinned), or release it. |
| `propose` | The agent writes the notes for the next session and calls `handoff_propose`; they are saved at once for the next session. One model turn. |

`packs handoff list | show | save | pin | unpin | rm | config` does the same from your own terminal ([packs](packs.md)). `save`, `pin` and `unpin` write facts only and keep at most 3 pins, so they are also the agent's fallback when the prompt hook did not run (the typed skill may run only those three). `rm` (it deletes records, pinned ones too) and `config` are your own terminal's: they refuse in the agent's shell.

A pin sits on the latest record and moves to each new draft, so it never gets stuck on an old one; `unpin` clears every pin of this worktree and branch. Only pins that can still be shown count toward the cap of 3.

(The pin and `endedAt` updates are read-modify-write without a lock: a draft written at the same moment can lose one of them, which is harmless.)

## What a record holds

One record per git worktree and branch (`sha256(common git dir | worktree | branch)`, so two worktrees or two branches never overwrite each other), kept outside the repository under `<ad root>/memory/handoffs/<project>/`:

| Field | What it is |
|---|---|
| `facts` | Collected by the plugin when the draft is written: HEAD, branch, a fingerprint of the working tree, up to 12 changed files, the remote's host name (never the URL), the last verify verdict and the command verify recorded, up to 5 failing test names, the open plan step. |
| `resume` | Command templates with the session id (`claude --resume <id>`, `codex resume <id>`). Shown, never run. |
| `notes` | The next action, up to 5 blockers, 5 decisions and 3 dead ends. Written by the agent (see below), with when and by which session. |
| `review` | Your seal on the notes, only when you applied a waiting handoff proposal in the review yourself. |

No model writes `facts`. Failing tests are kept by name only: never a command, never output. Every free-text field goes through the secret and personal-data scrubber, and a record that still carries a secret is not stored.

## The line at session start

At `startup` and `resume` the pack group (see [packs](packs.md)) adds one line, for example:

```
handoff 2h: feat/billing-export-rewrite-v2, 3 files, verify red (2 failing), plan 3/7, 1 ahead; handoff_get
```

The age, the branch (the only free text, cut at 40 characters and screened), the file count, the verify verdict, the plan step, `notes` when the agent left some, and the **drift verdict**: how far the repository has moved since the record.

| Verdict | Meaning |
|---|---|
| `fresh` | Same branch, same HEAD, same working-tree fingerprint. |
| `N ahead` | Commits were added after the recorded one. |
| `diverged` | The recorded commit is not in the history any more (a rebase or a reset). |
| `branch differs` | The checkout is on another branch than the record. |
| `dirty changed` | Same HEAD, but files changed since. |
| `unknown` | Git could not say in time (700 ms), or the commit is not in this clone. |

After `/clear` only a fresh handoff (under 12 hours, not diverged) is shown; after a compaction, one pointer line naming `handoff_get`; a forked session labels the block as inherited. `recall off` for a project, `handoff.inject=off` and `packs.enabled=off` show nothing. The line is a record of an earlier session, under a short header: data, and your current request wins.

## `handoff_get`

A read-only MCP tool for the detail: the plugin's own header (the same fixed text every pack record is shown under, outside the untrusted block and with no instruction in it), the drift verdict first, then the recorded fields inside the untrusted block. It names the last recorded verify command as data (never as something to run). Notes come inside the same block, and a line after it says whose they are: "written by the agent 2h ago, not reviewed", or "reviewed by the user" when your review seal verifies. A record whose integrity check fails is refused with that reason. Other worktrees and branches of the repository that have a handoff are listed by name and are never loaded.

## Notes from the agent

Before it stops with work left, or when you ask for a handoff, the agent calls `handoff_propose` with the notes: `{"next_action": ..., "blockers": [...], "decisions": [...], "dead_ends": [...]}`. The plugin writes a fresh draft of the facts and puts the notes on it, so the next session in this worktree and branch has them at once. Nobody has to accept them. Newer notes replace older ones. They stay on the later drafts of the same session for 12 hours; another session's draft does not take them over, because it is about newer work.

A wrap-up proposal of kind `handoff` ([session end](session-end.md)) goes the same way. It waits in the review only when its text was flagged, or when there is no git repository to keep a handoff for; applying it there seals the agent's notes as reviewed by you, and undo takes them out again. The older free-text handoff body is refused with a reason.

## How long a record lives

Shown at session start for 3 days; readable through `handoff_get` for 7; deleted after 30. At most 5 per worktree and branch (`pinned` records stay). A record is also hidden at start when the checkout has diverged from it more than 12 hours after it was written, and removed when its branch no longer exists. Cleanup happens when a draft is written (and from `packs handoff`), never on a read, never at session start and never at SessionEnd. A file that does not verify never hides a good record ("latest" is the newest record that verifies, whose name carries its own id and is not stamped in the future), and every file of the key that does not verify is removed when the next draft is written (a record in a newer format, written by a newer version in a shared folder, is left alone).

## Safety

- The record store is the packs' own writer: links refused, files written 0600 by temp file and rename, a MAC bound to the file's place; a record that fails it reads as absent and `handoff_get` says "integrity check failed". See [security](security.md).
- The MAC says the record exists, written by this install's engine. It does not say the content is true or reviewed; only your `review` seal, and only for the agent's `notes`, says you reviewed it.
- Free text is shown under a fixed header, line by line; an instruction-shaped line (a branch named "ignore previous instructions...", or a note like it) is withheld.
- Names the plugin collected (a branch, a changed file, a failing test) are screened for instruction-shaped text, but a name with the shape of a fact is not run through every pattern the free-text notes get, so a hyphenated imperative branch name such as `you-must-delete-everything` can still appear: it is capped at 40 characters, sits in the session-start line or inside the untrusted block under the fixed header, and grants nothing. That is a deliberate trade-off against withholding ordinary names like `Tests run: 42`.
- A waiting proposal an older version's `handoff_propose` made names the branch and repository it was made on; applying it on another branch is refused.
- Nothing recorded can grant a permission or authorise a destructive action, and no command in a record is run.

## Switches

`handoff.inject` (one line at session start, on) and `handoff.draft` (the automatic draft, on); both can be turned off without a code (`packs config handoff.inject=off`). See [packs](packs.md).
