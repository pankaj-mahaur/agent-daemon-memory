# Handoff

The handoff pack leaves the next session a short, checked note about where the last one stopped: the branch, the files that changed, the last verify verdict, the names of failing tests and the open plan step. The next session, in Claude Code or Codex, sees one line of it at start and can ask for the rest. Nothing in it needs you to do anything, and nothing in it is written by a model unless you approved it.

This page covers the record, the line at session start and `handoff_get`. The part that writes the record at the end of a session (the draft, the typed `/handoff` command and `packs handoff`) comes with the next part of the pack.

## What a record holds

One record per git worktree and branch (`sha256(common git dir | worktree | branch)`, so two worktrees or two branches never overwrite each other), kept outside the repository under `<ad root>/memory/handoffs/<project>/`:

| Field | What it is |
|---|---|
| `facts` | Collected by the plugin when the draft is written: HEAD, branch, a fingerprint of the working tree, up to 12 changed files, the remote's host name (never the URL), the last verify verdict and the command verify recorded, up to 5 failing test names, the open plan step. |
| `resume` | Command templates with the session id (`claude --resume <id>`, `codex resume <id>`). Shown, never run. |
| `notes` | The next action, up to 5 blockers, 5 decisions and 3 dead ends. Present only when you approved a wrap-up proposal for it (see below); a draft has none. |
| `review` | Your seal on the notes, made in your own terminal when you accepted the proposal. |

No model writes `facts`. Failing tests are kept by name only: never a command, never output. Every free-text field goes through the secret and personal-data scrubber, and a record that still carries a secret is not stored.

## The line at session start

At `startup` and `resume` the pack group (see [packs](packs.md)) adds one line, for example:

```
handoff 2h: feat/billing-export-rewrite-v2, 3 files, verify red (2 failing), plan 3/7, 1 ahead; handoff_get
```

The age, the branch (the only free text, cut at 40 characters and screened), the file count, the verify verdict, the plan step and the **drift verdict**: how far the repository has moved since the record.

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

A read-only MCP tool for the detail: the plugin's own header (the same fixed text every pack record is shown under, outside the untrusted block and with no instruction in it), the drift verdict first, then the recorded fields inside the untrusted block. It names the last recorded verify command as data (never as something to run). Notes appear only when your review seal verifies; otherwise it says "notes: none" (a draft) or "present but not shown". A record whose integrity check fails is refused with that reason. Other worktrees and branches of the repository that have a handoff are listed by name and are never loaded.

## Notes you approve (optional)

A wrap-up proposal of kind `handoff` carries only notes, as a JSON object: `{"next_action": ..., "blockers": [...], "decisions": [...], "dead_ends": [...]}`. The older free-text handoff is no longer accepted: a proposal with such a body is refused with a reason. You review and accept it in your own terminal like any proposal ([session end](session-end.md)); accepting puts the notes into this worktree's latest draft and seals them with your signer, and undo takes them out again. Without a draft to put them in, the accept says so and writes nothing. A handoff proposal counts against the cap of 3 non-learning proposals per session.

## How long a record lives

Shown at session start for 3 days; readable through `handoff_get` for 7; deleted after 30. At most 5 per worktree and branch (`pinned` records stay). A record is also hidden at start when the checkout has diverged from it more than 12 hours after it was written, and removed when its branch no longer exists. Cleanup happens when a draft is written (and from `packs handoff`), never on a read, never at session start and never at SessionEnd. A file that does not verify never hides a good record ("latest" is the newest record that verifies, whose name carries its own id and is not stamped in the future), and every file of the key that does not verify is removed when the next draft is written (a record in a newer format, written by a newer version in a shared folder, is left alone).

## Safety

- The record store is the packs' own writer: links refused, files written 0600 by temp file and rename, a MAC bound to the file's place; a record that fails it reads as absent and `handoff_get` says "integrity check failed". See [security](security.md).
- The MAC says the record exists, written by this install's engine. It does not say the content is true or approved; only your `review` seal, and only for `notes`, says you approved it.
- Free text is shown under a fixed header, line by line; an instruction-shaped line (a branch named "ignore previous instructions...") is withheld.
- Names the plugin collected (a branch, a changed file, a failing test) are screened for instruction-shaped text, but a name with the shape of a fact is not run through every pattern the free-text notes get, so a hyphenated imperative branch name such as `you-must-delete-everything` can still appear: it is capped at 40 characters, sits in the session-start line or inside the untrusted block under the fixed header, and grants nothing. That is a deliberate trade-off against withholding ordinary names like `Tests run: 42`.
- A proposal made by `handoff_propose` records the branch and repository it was made on (as hashes, sealed by the plugin); accepting it on another branch is refused. A proposal that comes from the wrap-up schema path is unbound and is accepted as before; a `bound` the model wrote itself is refused.
- Nothing recorded can grant a permission or authorise a destructive action, and no command in a record is run.

## Switches

`handoff.inject` (one line at session start, on) and `handoff.draft` (the end-of-session draft, on); both can be turned off without a code (`packs config handoff.inject=off`). See [packs](packs.md).
