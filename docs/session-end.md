# Session-end learning

When you type the wrap-up command, or when Claude takes up a session that ended without one, the
memory plugin turns what happened in the session into notes and **drafts**. A clean note (a learning, a recurring mistake) is in use in this project at once,
tagged `unreviewed` for the agent. A draft (a skill, a doc edit, a rule, a test gap) changes nothing until
you apply it with your own review command; nobody waits for that and nothing reminds you of it.

The plugin makes no model call. A deterministic collector builds a small brief; your own
session's model does the one pass; a deterministic submit step validates, scrubs, dedups
and stores. Cost is bounded: a 6k-token brief, 3k tokens out, one pass per session.

```
you type it, or a later session finds one waiting -> brief (code) -> one pass -> submit (code) -> notes in use, drafts kept
```

## When it runs

| Signal | What happens |
|---|---|
| You type `/agent-daemon-memory:wrap-up` | The pass runs now, in this session. `skip` skips this session; `--last` wraps up the newest earlier session that ended without one, never the one you type it in. |
| SessionEnd | A marker is written for a session that did something and got no pass. Nothing is shown. |
| PreCompact | A snapshot of the counters and the files touched. It never blocks. |
| The next session start | Drafts that expired or whose file changed are cleared away. When an earlier session is waiting, Claude gets one line about it (below). You are shown nothing. |

Nothing here runs at the end of a turn: no Stop hook asks for a wrap-up, blocks a reply or prints a line.
Subagent, headless, `ad` worker and flow-run sessions leave no marker, and neither does a session with
no edits, no commit and no corrections.

`/wrap-up` passes the host's session id, so a brief is always the session you mean. Without a name, `wrapup_brief` works only when exactly one session is open in the project (touched in the last 20 minutes, not ended and not yet wrapped up); with two it refuses rather than guess. Cost: about 4-8k tokens.

**What the brief says.** Your corrections, the files, the commits and `git diff --stat` since the session began, and the notes the session has saved already, by number. A lesson that is in the store is not saved again: `wrapup_submit` answers `already saved as note #12`.

**What you get back.** Notes are in use at once. When there are drafts, the answer ends with the command that applies them, `review --wrapup` ([review](#review)).

### When you forget the command

A new Claude Code session (a fresh start or `/clear`) in the project gets this line, for Claude:

```
An earlier session here (2 corrections, files edited) ended before its lessons were saved. Optional, after the user's request: `wrapup_brief` with `last: true` gives its brief, `wrapup_submit` saves what is worth keeping. It needs no question to the user and no report.
```

- **What Claude may do with it** is what the command does: notes marked `unreviewed`, and drafts that change nothing until you apply them.
- **When:** the newest session that waits had a correction or a file edited, ended at most 7 days ago and still has its transcript. Once
  for each such session, ever, whether Claude takes it up or not.
- **Never** in a headless, worker or flow run, on resume, after a compaction, where recall is off, or in mode `offer` or `off`.
- **Never where Claude Code would ask you** about the two tools. The line is there when your own settings run them unasked: permission mode
  `auto` or `bypassPermissions` as the `defaultMode` in your user settings, or allow rules for both, which `setup --allow-wrapup` adds. With a
  rule that asks or denies, or with none of these, nothing is said and the typed command stays the way.

The plugin's one Stop step is the handoff draft ([handoff](handoff.md)): it writes facts to a file and says nothing. Whatever a Stop step returns is dropped (`src/hooks/stop-steps.mjs`), so none can block a turn.

## What gets proposed

| Kind | On accept | Tier |
|---|---|---|
| `skill-new` | `SKILL.md` in the project's `.claude/skills` or your user skills folder, **as you choose** | C |
| `skill-update`, `skill-lesson` | The named edits (or one appended bullet) applied to that skill | C |
| `doc-update` | The named edits applied to an existing doc: a README, a CHANGELOG, a file under `docs/` | B |
| `doc-new` | A new file under an existing docs folder | B |
| `learning` | A note in this project's memory. A clean one is saved at once, not reviewed, and is no draft; this row is for one that was flagged and edited clean, or saved by an older version | A |
| `handoff` | Notes (next action, blockers, decisions, dead ends) added to this worktree's latest handoff at once, marked as written by the agent and not reviewed ([handoff](handoff.md)); it waits for the review only when its text was flagged or there is no git repository. The body is the notes as JSON; the older free-text handoff is refused. Counts against the cap of 3 non-learning proposals. | A |
| `test-gap` | One line in `handoffs/test-gaps.md`. Never test code. | A |
| `memory-file` | One note in the project's memory file, in the digest's own format and dedup. It steers future agents like a rule: tier C, never batch. | C |
| `recurring-mistake` | A note naming a mistake that came back, with the count the store holds for the note it points at; it links to the mistakes report. | A |
| `memory-stale` | A note the session contradicted is marked stale: not served in sessions any more (a note a rule is built on is left alone). | A |
| `backlog-item` | One line in the backlog file **you chose** for this project (`config wrapup backlog <path>`). No chosen file, no backlog items. | A |
| `eval-case` | A data file `evals/<name>.draft.json` (input, expected), in an `evals/` folder that exists already. Never code. | B |
| `skill-retire` | The skill's folder moves to an archive under the ad root. Not deleted; `review undo` moves it back (across file systems the copy is checked before the original is set aside in one rename, so it is never half deleted). Only when a vote rule says so: 5 or more fires in 90 days with a net negative vote, no fires in 90 days, or the covered code gone ([skill evolution](skill-evolution.md)); otherwise refused at submit. | C |
| `rule-suggest` | One rule line in `CLAUDE.md` and/or `AGENTS.md`, outside ad's managed blocks. | C |
| `setup-hint` | Text for you to act on by hand (a repeated prompt, a missing ignore entry). **Never applied**; reject it to clear it. | none |
| `rule-retire` | Takes a rule line an accepted `rule-suggest` added out of `CLAUDE.md` and/or `AGENTS.md`. | C |
| `catalog-adopt` | Installs one reviewed [catalog](catalog.md) item as a skill folder, in the project or your user skills folder. | C |

Not built, and refused by the validator with a plain reason: `guard-rule` (it would reach the rules
service, and a command-blocking rule written by a drafted proposal is not trivially safe) and
`skill-merge` (two files and one undo; `skill-retire` plus a `skill-update` does the same in two
reviewed steps).

Never proposed, whatever the kind: hooks, `settings*.json`, MCP configs, CI workflow files,
package scripts and lock files, `.env*`, `.git/`, `CLAUDE.md` / `AGENTS.md` / `GEMINI.md`
(except a `rule-suggest` line in the first two, outside ad's blocks, and `rule-retire` taking such a line out), the plugin's own files. Commits, pushes and deploys are never proposals. At most 8 proposals
per session, of which at most 3 are of a kind other than learning and recurring-mistake (a skill, a doc, a handoff, a memory-file or memory-stale line, a pack's kind; learnings and recurring mistakes are unlimited within the 8). The model is told so in the schema and the tool description. Each proposal is first checked on its own (invalid, a secret, excluded, rejected before, already waiting); then, over the 3, the lowest-risk survivors are kept (tier A, then B, then C, a flagged one after the clean ones; the order the model gave breaks ties within a tier) and the rest are dropped with a reason, their titles and kinds noted in the session so that review names them ("N proposals were over the per-session cap"). The count is the session's own counter, so clearing old records gives no slot back, and your own typed wrap-up has an allowance of 3 apart from the automatic pass's (known limit: the global 8 per session is shared between automatic and typed runs, so one that fills it leaves the other none). 6 KB per body, 200 lines per diff, 30 waiting in all.

**Skills from local evidence (local only by default).** The brief also carries a short "skill evolution" block (at most 2,000
characters): the lessons this project keeps coming back to (3 or more items over 2 or more sessions in 30 days), the repo files they
touch, the verify results of those sessions and the closest existing skill. It is built from this machine's learnings, queue, saved
briefs and verify results only; nothing is fetched. The screen flags `allowed-tools`, hooks and inline shell in any skill proposal (judged on the file a change would leave); one made from a
cluster is refused at submit for those and for scripts, and also names the cluster id, carries provenance and a `version` in its front matter, and is limited to 2 a
session; the checks refuse anything else at submit. See [skill evolution](skill-evolution.md). `evolve.research=off` removes the block.

**Web sources (opt-in, off by default).** A skill proposal may carry `sources` (a url and facts each, at most 3) only when you have turned on
`evolve.research=web` and typed the `skill-evolve` skill; otherwise it is refused. The sources are checked at submit and again at apply
(https, a public host, no quotation over 25 words, no shell, every url cited), signed with the record, and shown in the review as
`web source: url - facts`. Nothing is applied for you. See [skill evolution](skill-evolution.md).

**Trigger checks and limits for skills.** A change to an existing skill is checked against an eval set (at submit and at apply) and refused
if it would make the skill stop firing for its own prompts or fire for another skill's; a new skill whose trigger phrases already fire an
existing skill becomes an edit of it; the skills the wrap-up creates share 1,500 characters of the skill listing, and at most 3 new skills are
applied in any 7 days. The review shows the trigger check's result. See [skill evolution](skill-evolution.md).

A draft skill that overlaps an existing one with a similarity of 0.70 or more is rewritten into an update of that
skill (0.45 to 0.70 stays new, with the closest match named). A new doc that repeats an existing doc's
name or heading becomes an edit of it. A proposal you rejected before is not proposed again.

### A catalog item instead of a new skill

With the packs on, a `skill-new` draft that no installed skill takes is also scored against the closest [catalog](catalog.md) items
(the same overlap score, at most 20 candidates, 300 ms; on any error or a timeout nothing is said and the draft stays as it is).

- **Alike enough that an installed skill would get a `skill-update`:** what is stored is a `catalog-adopt` of that item under the draft's name. The draft's body and quotes are
  dropped; only its reason (240 characters) is kept. The submit line also names the `catalog adapt <id>` command, to write your
  own variant instead.
- **Only near** (a flag, not an update, by the rule above): the `skill-new` stays, and the review names the closest catalog item.
- **An item this can't adopt** (installed already, experimental, gated, more than skill folders), one whose adoption you rejected or
  that already waits, or the kind switched off: the draft stays a `skill-new`.

`catalog-adopt` takes an item id and version, a scope, an optional folder name and a reason; everything installed comes from the
shipped item, never from the model. It is refused for an item that is not accepted, is experimental or has a gate (those are
installed from your terminal), and when the version differs or the folder is taken. Accepting writes only the files the review listed: if they would differ by then, the proposal is outdated and nothing is written. No quotes are asked for: it claims nothing about
the session. The review shows the item's description, its stop conditions, the install plan and each file's hash. Accepting writes
every folder or none, and records them like `catalog install`; undo removes exactly those files, and the next catalog command drops
the record. It counts inside the 3 proposals of other kinds; for those past the limit the submit line gives the
`catalog install` command. With the catalog data missing or the packs off, wrap-up works as without the catalog.

A skill edit (`skill-update`, `skill-lesson`) on an installed catalog copy marks it as edited in the catalog's ledger.

### Templates and retired rules

- A `doc-new` may name a catalog template (`"template": "<id>"`). The document must then keep every `##` heading of it (a `{slot}`
  in a heading stands for any words), or the proposal is refused with the missing headings. Nothing is filled in or rendered. With
  the packs off the field is ignored.
- `rule-retire` names the rule line, its file (`CLAUDE.md`, `AGENTS.md` or `both`) and a reason: `cause-gone`,
  `replaced-by-check`, `superseded` or `wrong`. It only removes a line that a signed undo record shows the loop added, found exactly
  once outside ad's blocks: a line you wrote is yours to remove. Undo puts it back. When a skill of this project or of yours says
  that line, or names the `docs/rules/` file it points to, the proposal is flagged with the skill's name and is not applied
  as it stands: change the skill first, or remove the line yourself.

### The project map

A `doc-new` or `doc-update` for `docs/architecture.md` is the [project map](project-map.md), and the map pack adds checks to it (an
`augment` row on those two kinds, `src/packs/map/augment.mjs`). Any other doc is untouched.

- **At submit** the doc the proposal would produce is linted: the section markers, the size caps (8,000 characters, about 600 tokens a
  section), no other HTML comment, and the anchors. **An anchor that is not a tracked file or folder (`git ls-files`) refuses the
  proposal, with the reason** (the model is told which anchor; nothing is stored). A list item with no path inside its section's anchors
  is refused too. Only what the proposal touches is judged: a stale anchor in a section it leaves alone, and a line that was already in
  the doc, do not block an edit elsewhere. A new `docs/architecture.md` must have markers, and an edit cannot remove all of them. When
  git does not answer, the proposal is refused (the anchors cannot be checked).
- **At apply** the index is rebuilt; the line the review prints says so. Review shows a map proposal like any doc: a diff.
- When files a map section covers have changed, the brief carries a "project map: stale sections" block (at most 1,500 characters, stale sections only,
  computed from file contents; none when nothing anchored changed). The agent patches those sections with `doc-update` edits, at most 3 map proposals in
  a session, inside the 3 proposals of other kinds. See [project-map.md](project-map.md#when-the-map-goes-stale).
- Wrap-up still caps at 8 proposals per session, and a body proposal at 6 KB; a longer map arrives as updates. Adopting an existing doc
  (`packs map adopt`) stores the same kind of proposal itself and applies it with your token, so it shows up in review as applied and can
  be undone there.

## Review

One queue. `review` shows the wrap-up proposals after your notes; `review --wrapup` shows only
them. Rows are sorted handoff, notes, test gaps, docs, skills. Keys:

| Key | |
|---|---|
| numbers | pick or unpick rows |
| `a` | pick every tier A and B row on this page (**docs included**). Skills (tier C) are never picked by `a`. |
| `v N` | view the diff or the draft, why, the evidence quotes and any flags |
| `e N` | edit in your editor; the edit is scrubbed and screened again, and is what is applied |
| `x N` | reject; it is not proposed again |
| `y` | apply what is picked; it needs your own terminal. Tier C rows get one y/N of their own; a new skill asks where it goes. |

Words for `--kind`: `skills`, `docs`, `notes`, plus `rules`, `retire`, `memory`, `stale`, `mistakes`,
`backlog`, `evals` and `hints`. `a` never picks a rule, a memory line, a retired skill (tier C) or a setup hint. The typed `yes` lists every tier C proposal with its whole text (a rule, a memory line): nothing is cut.
A rule or a skill retire needs its own typed `yes`, which lists what it changes. A setup hint can't
be picked: do it by hand, then reject it (`x N`).

A rule, or a line for the backlog, is added to a file that other proposals add to as well, so it
has no stored diff and no base hash: `v N` shows what it would add to the file *as it is now*, and
apply writes that same thing. `review undo` of a rule or a backlog line puts the file back exactly when nothing changed since; when a later rule or item sits on top, only that proposal's own exact line comes out (once, outside ad's blocks; the heading goes with the last rule). If the line was edited or is there twice, nothing is touched and it says so: undo the later one first, or take the line out by hand.

`review --list` prints and changes nothing. `review --wrapup --kind docs --accept-all` applies
the ready docs after a y/N; skills and rules are never accepted in a batch.
`review undo <id>` restores what an accepted proposal changed, unless the file changed since
(then it says so and touches nothing). `review restore <id>` brings back an expired one.

A flagged row (the injection screen, or evidence that isn't in the session) can be viewed,
edited until it is clean, or rejected. It can never be applied.

**Expiry.** A proposal waits 14 days, then expires (restorable for 7 more). A proposal whose
target file changed since it was made is **outdated** at once and not offered; a newer proposal for
the same target and base replaces an older one. Accepted file edits are left uncommitted: the
loop never stages, commits or pushes.

**By pack.** Review prints one line of what waits by pack (`By pack: map 2, handoff 1, skills 1`): a pack's kinds under the pack's name, core kinds under their family (skills, docs, notes). `b <pack>` in the interactive review picks that pack's tier A and B rows on the page you are on, like `a`, and says how many more wait on other pages; tier C rows and flagged rows are never batched.

## Safety

- **Never auto-applied.** Apply code exists only in `src/wrapup/apply.mjs`, behind the review
  token (a real terminal, not the agent's shell, no agent above it). Only the review command
  reaches it: the hooks, the MCP tools and the submit step cannot. A guard test checks the import
  graph and mutation-checks the gate: remove it from a copy of the source and a probe sees the
  write it stopped.
- **A record can't be forged into the queue.** The loop's files live under the ad root's protected `memory/` folder (`<ad root>/memory/wrapup/<project>/`), never in the repository: an own-folder repository holds none of the briefs, sessions, proposals or undo records, so git cannot push them and an agent's write tools and shell cannot reach them. As a second layer every proposal and every undo record carries an HMAC made with this install's own key (`memory/wrapup.key`); apply refuses a record whose signature doesn't match, then re-validates and re-screens it, then recomputes the diff from its body or edits and the file as it is now, and refuses when that isn't the diff the user saw. The review shows the recomputed diff, in full.
- **What you read is what is written.** A bare carriage return (it can redraw text in a terminal) is flagged, shown as a visible mark and never applied. A skill proposal that adds `allowed-tools`, `hooks` or inline shell (`!` followed by a backtick command, or a ```! block) is flagged, named in the row ("ADDS ALLOWED-TOOLS") and never applied as it is.
- **The transcript is untrusted.** The brief holds typed turns, tool names, the final message
  and 200-character failure excerpts, never raw tool results or file contents. It opens by
  saying it is data. Every proposal's evidence must be a literal quote of 15 characters or more from what the brief showed, and the review says whether it came from your typed turns. Evidence only proves the quoted text exists in the session; it does not prove the proposal is right.
- **Secrets and personal content are scrubbed** from the brief and from every proposal (secret
  patterns, your home folder, e-mail addresses, phone numbers, `<private>` regions). A proposal
  that carries a real secret is dropped, not stored.
- **Write scope.** Apply writes only under the project root, the skills folder you chose, and the project's data folder, judged by the real path (a link out is refused, and a `docs` folder that is really `.claude/commands` is not docs). The refused list applies to the real path too, a doc path never holds a colon (NTFS streams), and an undo record's paths are checked against the same folders again. A file you edited since the proposal is never merged: the hash is checked, and checked again just before the rename, and a per-proposal lock keeps two reviews from applying one proposal twice. Undoing a new doc removes only the folders it made.
- **A rule never touches ad's blocks.** `rule-suggest` writes only `CLAUDE.md` and `AGENTS.md` at the project's root (real files, no link; an excluded file is left out; with `both`, whichever exists). The rule goes under its own heading at the end of the file, or at the end of that heading's section, never in or across a `<!-- agent-daemon:start|end -->` or `<!-- agent-daemon:learnings:start|end -->` block. A block never closed (it runs to the end of the file), a place inside a block, or any change to a block's text refuses the apply. A rule is one plain line: no HTML comment, no heading, no block marker. Undo may restore these two files only for a rule's own record.
- **Nothing is written that isn't shown.** A control character (ESC, BEL, backspace, DEL, C1), any Unicode format character (Cf: soft hyphen, zero-width, bidirectional, U+061C, U+206A-U+206F, U+FFF9-U+FFFB, the tag block), a variation selector, U+180E, and the blank-rendering letters (U+034F, U+115F, U+1160, U+3164, U+2800, U+FFA0): a proposal that carries one is flagged in every kind (never applied), a rule is refused outright, and the review prints each as a visible mark (`⟦U+001B⟧`) instead of stripping it.
- **Steering text rests on what you typed.** `your typed turns` is printed only when every evidence quote is one. A skill, a rule or a memory line whose evidence isn't all from your typed turns is flagged.
- **Only text that writes back byte for byte.** A file that isn't valid UTF-8 (Latin-1, a lone byte, a binary) is left alone by every apply and refused at submit; hashes are of the raw bytes. A rule or a backlog line is not added where a code fence or an HTML comment is still open. With `both`, a link to the other instruction file is skipped (it is written under its own name); a link as the direct target is refused. An undo record signs its kind.
- **A retired skill is moved, never deleted.** Only a plain folder directly under the project's or your user skills folder (no link in it or as it, at most 200 files and 2 MB). A hash of the whole tree is checked at apply, so a change since the proposal makes it outdated. The archive is under `<ad root>/memory/wrapup/<project>/archive/`, out of the repository and out of an agent's reach; undo checks the archived copy is still what was moved and that the name is free. This product's own skills are never retired.
- **The backlog is opt-in.** `config wrapup backlog <path>` needs your own terminal, is judged by the same path rules as a doc (no protected file, no `.claude`, no link, a text file) and is checked again at apply: switching it off or moving it blocks a waiting item.
- **Eval cases are data.** The file is made from the case's name, input and expected result, nothing else; the folder must be a plain `evals/` of the project; an existing file is never overwritten.
- **Notes are named by id, from this project's store.** A recurring mistake needs a note seen at least twice (the count is the store's); a stale mark needs an accepted note of this project. A note changed since the proposal makes it outdated.
- **One checked writer for the memory file.** Approving a `learning`, a `memory-file` or a `recurring-mistake` (and an undo, a forget or a reword) writes the project's memory file only through `src/memory/memory-file.mjs`: every folder from the project, its data folder or its own `~/.claude/projects/<encoded path>` folder down to the file is looked at without following anything, a link (or a file with more than one hard link) refuses the write, the real path must stay inside one of those three roots (not all of `~/.claude/projects`), and the append opens with `O_NOFOLLOW` (a rewrite is a temp file renamed over the file after its hash is checked again). The user-wide file is exactly `<ad root>/user.md` (a `user.md` anywhere else is walked like any other file). A candidate that is a link is skipped for the next one, so a repository that ships `.claude/memory/MEMORY.md` as a link to `~/.claude/CLAUDE.md` gets the note written to the project's own file instead. The review view prints `writes to: <path>` (and `really <path>` when it differs). A learning's undo takes its line out again, and removes the memory file when the apply made it and it still holds only what was added.
- **Skill front matter is read strictly.** `src/wrapup/frontmatter.mjs` reads a new skill's front matter key by key and refuses what could make a key mean something else: quoted keys (escapes decoded), merge keys (`<<`), anchors, aliases and tags, flow mappings, complex keys, tabs, duplicate keys, a `...` line (it never closes the block). A root mapping indented as a whole is read key by key at the first key's indent, and an anchor-looking line inside a block scalar (`|`, `>`) is text. The powers `allowed-tools`, `hooks`, `context`, `agent` and `shell` are named in the row ("ADDS HOOKS") whatever the spelling; a key outside `name`, `description` and a short list of display keys (`license`, `metadata`, `version`, `compatibility`, `when_to_use`, `argument-hint`, `disable-model-invocation`, `user-invocable`) flags the proposal. Every proposal's text, front matter included, is also scanned line by line for the same powers.
- **The record is bound to where it lives.** A signature (version 2) covers the project, this ad root's own id (`<ad root>/memory/wrapup.rootid`) and the status, so a record can't be moved to another project or install, nor a rejected or applied one turned back into a pending one. Signatures are lowercase hex. A record signed before version 2 still verifies under the old scheme but is shown as `RE-REVIEW`, is skipped by every batch accept and is never applied as it is: accepting it once re-signs it, and you look at it and accept it again.
- **The queue can't be filled with junk.** The 30-proposal cap counts the proposals that screened clean; flagged ones wait apart and are capped at 20 themselves, so flagged junk can't block a real wrap-up.
- **Your own terminal.** `review` (anything but `--list`), `review undo`, and turning the loop up
  are token-only: an agent's shell is refused. `wrapup brief`, `wrapup submit`, `wrapup skip`
  write pending data only and may run anywhere.

## Modes and opt-outs

`config wrapup off|offer|auto` (default **auto**). `auto`: the pass runs when you type the command, and Claude may make it for an
earlier session that ended without one ([above](#when-you-forget-the-command)). `offer`: only when you type the command. Turning it up needs your own terminal; turning it down needs nothing. The first use writes the settings file; a damaged file, or one deleted after that, reads as `offer`, never as the default. Switched off (the setting or `AD_WRAPUP=off`) also means `wrapup_submit` stores nothing, unless you ran the command yourself. At most 8 proposals per session counts across calls, and one brief takes one answer.

`config wrapup backlog <path>|off` chooses or clears the backlog file for the project you are in (choosing needs your own terminal; `off` needs nothing). A damaged or deleted settings file chooses none.

Opt-outs: `config wrapup off`; `/agent-daemon-memory:wrap-up skip` (this session); the words "no
wrap-up" in a prompt; `AD_WRAPUP=off` (CI, scripts); per kind (`config wrapup kinds -skill -doc`);
per path (`config wrapup exclude docs/internal/`); a setup without the `wrapup-*` steps. Off means
no state and no marker.

## Where it lives

Per project, under `<ad root>/memory/wrapup/<project>/`: `sessions/`, `pending/`, `briefs/`,
`proposals/`, `undo/`, `archive/` (retired skills), `locks/`, `ledger/`. A session's counters and its marker are deleted after 30 days. The settings are `<ad root>/memory/wrapup.json`. Accepted test gaps are written to the project's `handoffs/` folder (your data folder, or `.agent-daemon/handoffs/` for a repository you ran `ad init` in). The tools are
`wrapup_brief` and `wrapup_submit` ([tools](tools.md)).

## Hosts

**Claude Code** gets everything above: the typed command, the SessionEnd marker, the line at the next start and the PreCompact snapshot.

**Codex keeps the typed command only**, `$agent-daemon-memory-wrap-up`, written by `setup` as a skill. `setup` writes no Stop, SessionEnd or PreCompact hook for Codex, so a Codex session is wrapped up when you type the skill in it. Without a marker there is nothing for `--last` or for a line at the next start.

**The allow-rule offer (opt-in).** The typed command lists its two tools in its own `allowed-tools`, so it never asks. For a wrap-up you ask for in your own words, `setup --allow-wrapup` adds exactly two allow rules for the route in use (the plugin's tool names, or with `--no-plugin` the plain server's) to `permissions.allow` in your user settings. Each is a ledger item: a rule you had already stays yours, a rule you removed is simply gone, `setup --dry-run` shows what it would add, and `uninstall` takes out only the ones ad added, only from the closed set of those two names, leaving the file as it was byte for byte. Nothing is added unasked. With the two rules the line at the next start is there in every permission mode.

## Not built yet

Hosts without hooks (a typed command and the tools only); Codex's SessionEnd and a Codex
drafter (see Hosts); the background drafter; ad's `session-close` deferral and the flows `retro`
entrance; `guard-rule` and `skill-merge` (see What gets proposed).
