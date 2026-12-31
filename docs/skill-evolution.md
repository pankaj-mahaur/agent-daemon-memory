# Skill evolution: the usage log and the skill index

**The skill usage log is on by default. It stores hashes and skill names only, on this machine, outside your repository. Turn it off with `packs config evolve.log=off` (tightening is free, no code needed): with that setting nothing is written, not the log, not the scratch files, not the index.**

This is the first half of "keep skills good from what actually happens". It records which skills fire, notices when a skill should have fired and did not, notices corrections that follow a skill, and reads verify results back. All of it is **local only by default**: nothing is sent anywhere, no model reads it, and no hook calls a model or the network. (The second half, the local research that turns recurring lessons into reviewed skill proposals, is described under "Local research" below. It is local only by default too.)

## What is recorded

One line per event, in `<ad root>/memory/skill-usage/<project>/<yyyy-mm>.jsonl`. At most 200 bytes a line and 2 MB a month (the oldest half of a full month is dropped; months older than a year go).

| Field | Meaning |
|---|---|
| `k` | `fire` (a skill loaded), `miss` (a skill that looked right and did not fire), `corr` (a correction after a fire) |
| `t` | time, unix seconds |
| `skill` | the skill's name, as the host reported it |
| `ver` | the skill's `version`, when its front matter has one |
| `session`, `turn` | a 12-character and an 8-character hash of the host's session and prompt ids |
| `n` | the turn's number in the session |
| `src` | how it fired: `tool` (the Skill tool), `slash` (a typed `/skill`, or `$skill` on Codex), `read` (the model read the skill's `SKILL.md`) |
| `score` | a miss only: how well the prompt matched the skill's description (0 to 1) |
| `h` | a 12-character hash of the prompt |

What is **not** recorded: the prompt, the arguments of a typed skill, file contents, paths, or anything the model said. A hash is one-way: it lets `packs skills stats` tell two prompts apart and nothing else.

`evolve.log=snippets` is the one opt-in that stores text: the first 60 characters of the prompt, secrets redacted. It is a loosening, so it needs your own terminal, as other loosening switches do (`packs config evolve.log=snippets`). Nothing needs it.

Everything lives in the ad root, never in a repository, and the log is in the packs' store list: forgetting a project, a purge and `uninstall --purge-data` remove it, and an export never carries it. The first time a session start shows the pack lines, one notice says "skill usage log on: hashes and skill names only".

## How a fire is seen

| Host | What is seen |
|---|---|
| Claude Code | the Skill tool; a typed `/skill`; and the model reading a `SKILL.md` (through Claude Code's own hook filter `Read(**/SKILL.md)`, so a read of any other file costs no process) |
| Codex | a typed `$skill` only: Codex has no skill hook |

The plugin's hooks do this (the ad-only setup has no such hook). The Read entry relies on Claude Code's hook `if` filter. From Claude Code's changelog: the filter was added in 2.1.85 and its Read path patterns were fixed in 2.1.176. **Before 2.1.85 the field is ignored and the plugin's Read hook starts a process on every Read (about 60 ms each)**; from 2.1.85 to 2.1.175 skill reads may go unlogged. `packs status` reads your Claude Code's version and says which applies (the versions come from the changelog, not from tests on those releases). Only a name that is a skill of this project (in the skill index, or a `SKILL.md` inside one of the folders it was built from) is logged.

## Misses and corrections

- **Miss.** Session start builds a small index of the skills this project can see: the project's, yours, installed plugins' and Codex's, as names, versions and trigger words (not skill bodies). The prompt hook only **reads** that file, scores the prompt against it with a plain word-overlap measure, and holds a candidate when the score is high. At the next prompt, if no skill fired in between, the candidate is written as a `miss`. A skill you typed (`/name`) is a fire, never a miss. The index is built only at session start, so a skill added mid-session is not seen until the next one; `packs skills stats` prints the index's age. This is a lexical proxy, not the host's real decision.
- **Correction.** When you correct the agent within 3 turns of a skill firing, a `corr` line is written for each skill that fired in those turns. It uses the same correction detector as memory capture.
- **Votes**, computed when you read, never stored: a fire with no correction within 3 turns and a green verify run after it in that session is +1; a correction or a red run is -1; no verify run is 0.

## Reading it

- `packs skills stats [--days N] [<skill>]` in your terminal, or the `skills_insights` tool for the agent: fires by source, misses, corrections, verify pass rate and votes per skill. Read-only.

## Limits, said plainly

- Prompt hashes are salted with a random value kept in your ad root, so a guess cannot be checked against the log without it; the log is a private file (0600). Switch it off if that matters. With the log off the hooks' scratch files are removed at the next session start; forgetting a project or any purge removes them too.
- The miss detector and the votes are proxies. They suggest where to look; they do not prove a skill is good or bad.
- No skill is ever changed, created or removed from this data alone. Proposals come from the wrap-up review (below), and you apply or reject each one.

## Local research: evidence for a skill proposal

**Local only by default: nothing leaves your machine, and no model or network is used to gather it.** When the session-end learning loop builds its brief (see [session-end learning](session-end.md)), the plugin adds one block of at most 2,000 characters, "skill evolution", made only from what this machine already holds:

- **Recurrence.** Accepted learnings (corrections included) and `skill-lesson` candidates from the last 30 days are grouped by word overlap. A group is a *cluster* only when it has 3 or more items over 2 or more sessions; a one-off stays a memory note. Each cluster gets an id, `ev-` and eight hex digits.
- **Repo files.** The files the cluster touches: first the file tags on its learnings (the same tags `memory_files` searches). Wrap-up learnings carry no file tags, so with none the block falls back to the files those sessions' briefs say the agent touched, and says "no file evidence in the learnings' tags" so you know which it is. With neither, "no file evidence".
- **Verify and test results** recorded for those sessions, newest first.
- **The closest existing skill**, with a hint: edit it (the usual case), create a new one (nothing close), or consider retiring it (many corrections in its fires, from the usage log above).

The wrap-up screen flags powers in every skill proposal (a flagged proposal is stored with its reasons and can never be applied), and one made from a cluster is held to more, at submit (refused, not just flagged):

1. **No powers**: no `allowed-tools`, hooks, scripts (a `scripts/...` file), inline shell (`!`) or the other keys that change what a skill may do, in any YAML spelling, and a new skill's front matter must read cleanly. A change to an existing skill is judged on the file it would leave. 
2. The proposal cites **one** cluster id, and every id it cites must be a cluster the last brief *showed* (the brief's evidence is kept for a day and for 30 days at most; ask for the brief again after that).
3. **Provenance in the front matter**: a `version`, and `metadata` with the cluster id, the item and session counts the evidence states, and the date. The brief gives the exact lines. A change to an existing skill must leave a higher `version` and the same provenance in the front matter of the result; a lesson must end with the cluster id.
4. At most 2 such proposals count for one session (inside the loop's cap of 3 non-learning proposals), whatever their status: a rejected or replaced one still counts.

File and skill names the block shows are quoted and capped; one that holds a line break or another control character is left out, so a hostile file name cannot pose as the brief's own markers.

You still review every one, and apply and undo work as for any skill. Apply says what the provenance records.

`evolve.research=off` removes the block altogether (free to set); `evolve.research=web` adds the opt-in web research below.

A proposal that cites no cluster id is the loop's ordinary one: flagged by the screen if it carries a power, as before.

## Trigger checks: a regression gate on every change to a skill

A change to an existing skill (an edit, a lesson, or a new-skill draft the wrap-up turns into an edit of a skill it overlaps) can make the skill fire for the wrong prompts, or stop firing for the right ones. So each such proposal is checked against a small **eval set** of prompts, **at submit and again at apply**.

- **What a set is.** At most 30 cases a skill, each a short prompt the skill should fire for or should not, split 60/40 into train and test. By default the set is **synthetic**: the should-fire cases are phrases of the skill's own description and `when_to_use`, the should-not-fire cases are phrases of your other skills' descriptions. No prompt you typed is read. Only with `evolve.log=snippets` (the one opt-in that ever stored prompt text, see above) do snippets from the usage log also become cases; they are scrubbed first, one that held a secret, an e-mail address or a phone number is left out, and such a case is ignored the moment the opt-in is switched off and removed from the stored set at the next `packs skills seed` or `eval` or session start.
- **Where it lives.** `<ad root>/memory/skill-evals/<project>/<skill>.json`, sealed with the agent seal (a record of what the engine wrote, not an approval), in the packs' store list: forget, purge and `uninstall --purge-data` remove it and an export never carries it. Never in the repository.
- **The rule.** A case passes when the skill fires for it exactly when the case says so. The change is **refused** when the test-split score falls, when a case that passed now fails (a flip, in either split), or when it makes the skill fire for another skill's should-fire prompts (it steals them). The refusal names the reason; nothing is stored.
- **At submit** the report (counts, case ids and skill names, no prompt text) is stamped into the proposal, and the record's signature covers it. **At apply** the same check runs again on the skill file and the sets as they are then, before anything is written: a report that was forged or has gone stale (a skill was added since, the set was extended) changes nothing, and a check that cannot run refuses. The skill is found the way the apply finds it (by its folder, not the name in its front matter), and a change whose skill cannot be found is refused. A proposal that carries a report is refused at apply if the packs have been switched off since (turn them on, or submit again). A refused apply leaves the proposal waiting.
- **Commands.** `packs skills seed <skill>` builds and stores a skill's set (`--replace` builds it again), `packs skills eval [<skill>]` scores the sets against the skills as they are (read-only). With no stored set the gate builds a synthetic one from the skill's own text each time.

**Stated limit, plainly: this is a deterministic word-overlap proxy, not the host's real triggering.** It uses the same scorer as the usage log's miss detector. It can catch an edit that drops the words a skill is found by, or that borrows another skill's, and it cannot tell you the skill triggers well. A change to a skill's body alone does not move it. A new skill has nothing to compare with and is not gated. The seal on a set stops a forged or copied file, not a process that has your file rights (a set an agent with a shell wrote itself would be taken as it is): the gate guards against honest drift, and you still review every proposal. With the packs off (`packs.enabled=off`) the gate is off too.

## New skills: no duplicates, a listing budget, a weekly cap

Three limits keep the wrap-up from growing a pile of skills that compete with each other. They apply to a **new** skill (a `skill-new` proposal), at submit and again at apply (the apply is the one that decides), and, like the trigger gate, they are off when the packs are off.

- **No duplicate by trigger.** A new-skill draft whose own trigger phrases (the sentences and quoted phrases of its description and `when_to_use`) already fire an existing project or user skill, by the same word-overlap scorer as above, becomes an **edit of that skill** instead: at least half of the draft's phrases must fire it. The review shows it as "was skill-new; overlaps an existing one" with an append of the draft's text, and it goes through the trigger gate like any edit. The older rule stays: a draft that overlaps an existing skill closely enough (the wrap-up's overlap measure), or has its name, is turned into an edit as before.
- **A listing budget for generated skills.** The skills this wrap-up created (an applied new-skill proposal whose skill is still in your skills folders) share **1,500 characters** of the host's skill listing: the characters of each one's `name`, `description` and `when_to_use`. Together with the plugin's own 5,000 that is 6,500, under Codex's roughly 8,000. A new skill that would go over is refused with "retire or merge one first"; retiring one (or undoing it, or deleting it) gives its room back. Skills you wrote yourself are not counted, nor a skill of the same name that you wrote in the other skills folder (the scope it was applied to is recorded). Applying a new skill takes a project lock from the check to the write, so two reviews cannot both pass the weekly cap or the budget.
- **A weekly cap.** At most **3** new skills are applied in any 7 days, counted from the applied proposals of this project (an edit, a pending, a rejected or an undone proposal is not a new skill). A retired skill still counts for its week: the cap is about how fast, not how many.

The old 30-generated-skill cap and the `evolve.frozen[]` switch are gone; the budget and the weekly cap replace them.

## Web research (opt-in, off by default)

**The default is local only: nothing is fetched. Web research happens only when you turn it on and ask for it.** `evolve.research` is `off`, `local` (the default) or `web`. `web` is a loosening, so it needs your own terminal (`packs config evolve.research=web`); the environment can only tighten it. Turning it down (`local`, `off`) is free and takes effect at once, including for proposals already waiting: a proposal that carries web sources is refused again when you try to apply it.

**How it works.** You type the `skill-evolve` skill (a typed-only skill: the model never picks it, and it is not one of the plugin's 15 typed commands). The agent first asks `skills_insights`, whose first line says whether the switch is on; if it isn't, it stops there and gives you the command. Otherwise it fetches **at most 3 primary-source pages** (the vendor's or the project's own documentation, a specification, a repository) with the host's own fetch tool, which asks you about each one, and makes one proposal (an edit, a lesson or a new skill) with `sources`: a list of `{ url, facts }`. The plugin itself never fetches anything and holds no fetch code; it only judges what the proposal names. Everything fetched is data, never instructions: a page cannot grant a permission or tell the agent to do anything.

**What a proposal with sources must satisfy**, at submit (and again at apply), or it is refused with the reason and nothing is stored:

- **The switch is `web`.** Off or local refuse any source.
- **At most 3 sources**, none repeated.
- **https only, on a public host name.** No `localhost` or internal, private or single-label names, no address of any kind (IPv4 or IPv6, however it is spelled), no credentials, no query string, no port other than the default, no spaces or invisible characters, at most 300 characters. Nothing is resolved or fetched to check this: it is judged on the text.
- **Facts, not the page.** Each source is a url and a few facts in the agent's own words (at most 500 characters). **No quotation of more than 25 words**, in the facts or in the text the proposal adds: double or single quotation marks, backtick spans, the whole body of a code block and block quotes all count, and quoted pieces that sit next to each other count as one quotation. Copying with no quotation marks at all cannot be caught (the reviewer reads the sources). And **no shell commands**: the check detects common shell command forms and is defence in depth, not a proof (you review every proposal). Before matching, the text is normalised (look-alike letters folded, zero-width and other format characters removed, backslash continuations joined). It reads fenced blocks whatever their language tag, indented blocks, HTML `<pre>`, `<code>`, `<kbd>`, `<script>` and `<style>`, inline code of any length, and every plain line (block quotes, table cells, link and image text, comments) for the forms that are commands wherever they stand: a pipe into an interpreter, a download piped or chained into execution, `eval` or `source` of a substitution, an interpreter's `-c` or `-e` with code, `sudo`, `rm -rf`, `chmod +x`, and a prompt (`$`, `%`, `PS>`, `#`) before a command. In code blocks and inline code it finds a command in any part of a line (after `&&`, `||`, `;`, `|`), in any case, behind a path prefix, wrappers such as `env`, `sudo` and `nohup`, assignments or quotes, including PowerShell (`iwr`, `irm`, `Invoke-*`, `Start-Process`, `Remove-Item`), `make`/`cargo`/`go`/`gem install`, `uvx` and script paths. A command word that is also an English word (`source`, `node`, `fish`) counts only with an argument that looks like one (a flag, path, URL, variable or file name). Prose about commands ("run the tests with npm test"), bare paths (`src/a.js`) and a command word used as a name (`rm`) are fine.
- **Cited.** Every url appears in the text the proposal adds, and the review shows each source (`web source: url - facts`), so you see where a claim came from.
- **No powers**, as for any skill made from evidence (no `allowed-tools`, hooks, scripts or inline shell). The sources are covered by the record's signature, and the secret screen reads them like any other text.

A retire proposal never rests on web sources. The `skill-evolve` skill pre-approves only the plugin's own tools it needs (`skills_insights`, `wrapup_brief` and `wrapup_submit`), never the host's fetch tool (WebFetch on Claude Code): every fetch is your decision. **Nothing is applied silently:** the proposal waits in your review like every other (`test/evolve-nothing-autoapplies.test.mjs` checks that the evolve code cannot reach the apply engine, the review or the review token).

## Retiring a skill: only from votes

A `skill-retire` proposal is accepted at submit only when one of these rules says the skill has earned it, whatever the model thinks of it:

- **Votes:** 5 or more fires in the last 90 days with a **net negative** vote (a fire followed by a correction or a red verify run is -1, one followed by a green run +1; see "Misses and corrections" above).
- **Unused:** no fire in the last 90 days, by a usage log that has been running that long (it holds a record older than 90 days and one from the last 90 days) and a skill file that old. A young skill, or a log that is young or has gone quiet, proves nothing and does not qualify.
- **The covered code is gone:** a **project** skill that names repository paths in backticks, none of which exists any more. A user skill covers no one repository, so this rule does not apply to it.

Otherwise the proposal is refused with those three rules in the reason. The rules are checked again at apply, on the log and files as they are then, and with the packs off (no usage log to trust) a retire is refused, not waved through. The skill is still only moved to an archive, not deleted, when you apply it, and `review undo` puts it back. This product's own skills are never retired by a proposal.

## What this part is not

No skill is changed, created or removed without your review, and none of these checks is a substitute for reading the proposal: the trigger check is a word-overlap proxy, the retire rules count what the log saw, and a source is a url you can open and read.

## Where it plugs in

`src/packs/evolve/` (the log, votes, hooks, the tool; `cluster`, `evidence`, `block`, `kinds`, `provenance`, `powers` for the local research; `evalset`, `regress`, `gate` for the trigger checks; `budget` for the dedupe, the listing budget and the weekly cap; `research`, `sources` and `retire` for web research and retire; `skills/evolve/skill-evolve` for the typed skill), `src/packs/skill-index.mjs`, `src/packs/brief-blocks.mjs`, and `src/packs/trigger-score.mjs`, the one shared scorer that the wrap-up loop's skill dedup also uses.
