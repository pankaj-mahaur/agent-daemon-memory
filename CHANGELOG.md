# Changelog

## Unreleased

- **A line at the right moment** (the Claude Code plugin): when what you ask for is a kind of task the catalog has a reviewed procedure for, Claude
  is told its name; when code changes in a second file, it is told which checks the project has. Once per session each, text only.
  `packs config guide.moments=off` turns it off ([packs](docs/packs.md#a-line-at-the-right-moment)).
- The guide at session start names what the catalog is good for, and `verify_plan` and `catalog_get` are there from the start in Claude Code too
  (about 200 tokens per session).

## 3.6.0-beta.4 (beta)

- **The Claude Code plugin lists the catalog's tools by itself.** Your own `packs config catalog.serve=off` (or `packs off`) turns them off
  there. Other hosts and the installer's entries work as before: off until `install --catalog` ([install](docs/install.md#the-catalogs-tools-optional)).
- **Three tools are there from the start in Claude Code** (2.1.285 or later): `memory_search`, `handoff_get` and `catalog_search`. They used to wait
  behind Claude Code's tool search. It costs about 700 tokens per session; `packs config guide.tools=off` turns it off.
- The server's instructions now say when to use which tool: before relying on a project fact, when continuing earlier work, before saying a change
  works, and that small edits need none of them.
- **A short guide at session start** (startup, `/clear`, after a compaction): how many notes this project has, which kinds of checks, and which of the
  plugin's skills. At most 900 characters, and not where the project block is already in an instruction file. `packs config guide.inject=off` turns it
  off ([packs](docs/packs.md#the-guide-at-session-start)).
- **Notes about a file come up when Claude touches it** (the Claude Code plugin): a saved note that names a file is shown when Claude opens, changes or
  deletes that file, once per session. Text only, nothing is blocked. `packs config guide.files=off` turns it off
  ([packs](docs/packs.md#notes-about-a-file)).
- `memory_files` also finds notes that name the file in their text, not only those tagged with it.
- **`catalog_search` brings the beginning of the text of a clear match**, below the cards, so one call is enough to start. At most 3,500
  characters, about half of the items in full; `catalog_get` reads the whole. No text comes when two items are close, or for an experimental
  item. `catalog find` prints the cards only, as before ([catalog](docs/catalog.md#a-clear-match)).
- Fixed: `update` left flow's skill and agent files (hosts without plugins) at the old version. It now refreshes them where flow is installed, and adds
  no flow where it isn't.
- Fixed: **notes saved under Windows were invisible on Linux and the other way round** (WSL, or one disk with two systems): `D:\work\shop` and
  `/mnt/d/work/shop` are one project now. An old store no longer turns `D:\…` folders into entries inside the folder ad runs in.
- Fixed: a sentence that only made sense in its conversation ("keep that in mind", "the second one only") was learned as a lasting note. It is kept now
  only when it stands alone, or the half of it that does.
- Pieces of sentences that the first versions stored ("being a query") are no longer shown by themselves; `memory_search` still finds them.
- Fixed: "add a dialog whenever you delete a project" was learned as a rule; "whenever you" counts for the agent's own work only.
- **Session-end learning no longer waits for you to remember the command.** When the last session had a correction or edits and nobody wrapped it up,
  Claude gets one line about it at the next start (once, for a week) and may save its lessons by itself. Nothing asks you: the line is only there
  where Claude Code runs the two tools without a question. `config wrapup offer` keeps it to the command
  ([session end](docs/session-end.md#when-you-forget-the-command)).
- Fixed: **session-end learning never saw a Claude Code session.** It took a variable that Claude Code sets in every session for the mark of a helper.
- Fixed: `/wrap-up --last` never found the earlier session, because it looked for the one it was typed in.
- Fixed: the wrap-up brief always said "git: not available" and "nothing captured yet". It now has the commits and the changed files, in a linked
  worktree too, and lists the notes the session saved. A lesson the store has is not saved a second time.
- Fixed: after a wrap-up with drafts the answer said there was nothing more to do. It now names the command that applies them.
- Fixed: a session that ended while Claude was in a subfolder was not recorded for a wrap-up, and after `setup` the wrap-up settings read as damaged.
- Fixed: "repeated corrections" in `report` was always 0, because only reviewed notes were looked at; the same for merging and ageing (`consolidate`).
- Fixed: a catalog bundle with one experimental item could not be installed at all (13 of 66, `node` and `python` among them). That item is left out now.
- Fixed: a note was sent back as "recalled" with the very prompt that made it. The import said nothing is used before you accept it, which was not so.
  `mistakes` ends with the command that saves what it found.
- Fixed: **"never push without asking me" was thrown away** as a way around a review. A typed rule that asks for more care is kept.
- Fixed: a corrected fact came up in its old form for half a year ("the database is on 5433" after "5440 now, not 5433"). A newer note that says no
  to the older value replaces it at once, and `memory_search` puts it first.
- Fixed: `memory_feedback`, `memory_profile` and `memory_timeline` only knew reviewed notes, so for most people they did nothing.
- Fixed: `memory_mode` spoke about the earlier session after `/clear` or a resume. The weekly line at session start could never show.
- The handoff names the open plan's next step, as its description says. It no longer promises test names it doesn't have.
- Fixed: what you said while Claude's shell was in a subfolder was saved for that subfolder and never came back in the project.
- The plainest corrections are heard: "no, use pnpm", "no semicolons please", "you should not commit on main".
- Fixed: a plain task was learned as a lasting note when its text said what "we" do or what is "always" so ("write packQty: how many units we ship").
  A request now teaches only the rule it also states ("fix the test, we use vitest here", "… from now on"); `forget` removes notes learned before.
- Fixed: after an update, `doctor` could keep calling the skill folders old when only their version stamp was.
- `doctor` checks a server's two protocols at the same time, so it finishes sooner, most of all on Windows.
- Fixed: the Claude Code plugin's skill and the project block sent the agent to two record tools the plugin doesn't have. They now say what
  happens: the hook saves corrections, and `/agent-daemon-memory:remember` saves what you ask for. Run the project setup again to renew a block.
- Fixed: the verify plan and summary said "nothing skipped" for a change with a migration, an API document, a Dockerfile, UI, sign-in code or a new
  dependency. They now list these as not checked by the engine, each with the skill to read, and name changed code that no test mentions.
- Fixed: a verify plan said "Done for this diff" before anything had run. It says that nothing has run and how to run it.
- Fixed: `plan_write` refused `done: 2`; one number works now as well as a list. A file the plan itself created is no longer reported as "already exists".
- Fixed: `/agent-daemon-memory:mode` alone in auto mode, or with a name that is no mode, made Claude say that the hook wasn't running.
- Fixed: `packs map adopt` could take an "Overview" with one path for the modules, so later changes went unnoticed. A heading that names the modules
  wins, and every path a section names is watched.
- `map_get` says which sections are stale, and shows a section when only `section` is given.
- Fixed: `skill-evolve` read web pages first and learned only then that web research is off. It asks before the first page, and tells you the command.
- Fixed: the `verifier` agent looked for the technique guides in a folder that doesn't exist, and the verify skills' commands failed when the skill was
  opened as a file.
- Nine skills that are only steps of others (`plan-write`, `verify-ui` and the like) are no longer in your `/` menu.

## 3.6.0-beta.3 (beta)

- **An agent can run the update when you ask for it.** `npx agent-daemon-memory@beta update` brings memory that is already
  set up to that version, with no question and no terminal. It adds no host, changes none of your choices and never goes
  back to an older version ([install](docs/install.md)). The first install, setup and uninstall stay yours.
- Fixed: on a busy Windows computer, two session starts at the same moment could still both show the start banner.

## 3.6.0-beta.2 (beta)

- **Breaking: nothing in the plugin asks you, waits for you or blocks the end of a turn any more.** No hook opens a
  question, no command needs a dialog or a typed code, and an agent that works alone is never held up. In detail:
  - **Plans need no approval.** A plan is recorded and the work goes on. The approve code, the write gate and the Stop step
    are gone; `plan.gate` is accepted and does nothing ([plans](docs/plan.md)).
  - **The work modes `plan-only`, `guided` and `step-through` are gone**, and no phrase such as "make a plan" sets a
    stricter mode. `read-only` is guidance. A saved mode that no longer exists reads as `auto`.
  - **Notes are used without a review.** What you type is active in that project from the next session. What an agent wrote
    is served too, marked `unreviewed`, and never fills the session start or becomes a rule. Flagged text and secrets stay
    out. `review` is an optional clean-up list; `config review strict` brings the old way back ([review](docs/review.md)).
  - **Handoff notes and the project map** reach the next session at once, marked as not reviewed.
  - **Verification** never holds a turn. `verify_run` starts none of the repository's own code: it names the command, and the
    agent runs it in its own shell. `verify trust-repo` and the `stopcheck` setting are gone ([verification](docs/verification.md)).
  - **Self-protection is replaced by one small block**: deleting, moving away or emptying `~/.claude` or the memory folder is
    refused, and nothing else is. It is on after the update, also where self-protection was off; `protect off` in your own
    terminal turns it off. It doesn't see a delete inside a script file ([security](docs/security.md)).
  - **Your own rules** keep working: a rule that asked is now a short note to the agent, a rule that blocks still blocks.
    `flows enforce`, the safety offer and `config history-preview` are gone.
  - **Commands in your own terminal** ask one y/N at most and take `--yes`. An agent that tries one is told that it is yours
    and to carry on.
- **Flows run to their end.** A typed preset takes sensible defaults, lists its choices and applies its result by itself when
  the checks pass, with an undo point. Files that run code by themselves (hook folders, agents' and editors' settings, `.env`)
  are left out and listed, a result whose recorded verdict is not a pass is not applied, and a large project stops after six
  parts with the command that continues.
- A removed or rejected note can't be saved again by an agent.
- Fixed: verify calls inside a flow run were always refused.
- Fixed: undoing an applied flow result keeps each file's own permissions.
- Fixed: `handoff` commands and tools wait for a slow git as long as they are meant to (2 to 3 seconds, not 700 ms), and a
  git that runs out of time is never read as a detached HEAD.
- Fixed: on Windows, the signing-key creator could take another process's new key file for its own unfinished one and
  remove it, when hard links are unavailable and its write failed.
- Fixed: on Windows, two session starts at the same moment could both show the start banner.

## 3.6.0-beta.1 (beta)

A beta with no promises: the item catalog, with 665 items (skills, presets, workflows, templates, agents, rules,
references and learnings) and 66 bundles. More items follow in later releases.

- **Install catalog items, from your own terminal.** `catalog plan` shows what would be written and
  `catalog install|uninstall|update|pin|unpin` write it: each prints its plan first, has `--dry-run`, and
  refuses an agent's shell or a pipe with the command for you to type. An update never overwrites a file
  you changed. `catalog status|verify|doctor` read what is installed, the wrap-up brief names installs
  that drifted, and the typed `catalog-install` skill plans with you. No install writes a hook, a
  setting, a script or a tool grant ([catalog](docs/catalog.md#install-update-and-uninstall)).
- **Catalog search finds the right item more often.** It knows some 2,000 everyday near words and
  phrases such as "go live", reads what
  other items say an item is for, and weighs each field by its own length ([catalog](docs/catalog.md)).
  It also learns from example questions written for each item, which no answer shows, and words that stand
  near each other in your request count more where an item has them near each other too.
  A request it has nothing for gets "no confident match" in a large catalog too: words no item knows count
  against an answer.
- **No links to catalog items that are still to come.** Such an item is not offered as a neighbour, a link or an
  install; where a text points to it, you read its title and "not in the catalog yet"
  ([catalog](docs/catalog.md#planned-items)).
- An item may ship when search shows it among the first five answers to the requests it is for; the first two stay
  the aim ([catalog](docs/catalog.md#search-quality)).
- **Catalog search is in beta.** A prerelease may ship with search a little under the bar for a stable release: the
  right item first at least 66% of the time and among the first five 85%, where a stable release needs 70% and 90%. The
  release check says what is still missing ([catalog](docs/catalog.md#search-quality)).
- At most six items may ship although search misses them too often. Each is listed with its reason in
  `catalog/eval-exempt.json`, and must go from the list once it passes ([catalog](docs/catalog.md#search-quality)).
- A bundle's on-demand members are shown with it and named in the plan, but not installed with it. Install one by
  its id. Copies you have stay ([catalog](docs/catalog.md#detection-and-bundles)).
- **Make a catalog item yours.** `catalog adapt <id>` writes your own copy of a skill for one project,
  from the shipped text or your draft, and no update writes over it. `catalog use <id>` prints a
  template or rule, or creates it as a new file under `docs/`. Both write only from your own terminal
  ([catalog](docs/catalog.md#your-own-copies-templates-and-rules)).
- **See what gets used.** A local log keeps shipped item ids and counts, never your words or paths, and
  `catalog stats` shows items never used and searches with no confident match. `evolve.log=off` turns it
  off ([catalog](docs/catalog.md#usage-log)).
- Secret redaction knows RunPod API keys (`rpa_...`).
- Seed lessons of a catalog `learning` item become one note per table row in a file for
  `learnings import`, waiting for your review.
- The project setup block has one more line, for `catalog adapt` and `catalog use`.
- **Wrap-up can offer a catalog item.** A new-skill draft that repeats a reviewed item becomes a
  `catalog-adopt` proposal (a closer draft is only told the item's name), a new doc may name a `template` whose
  headings it keeps, and `rule-retire` takes out a rule line the loop added (flagged when one of your skills depends on
  it). Each waits for your review
  ([session end](docs/session-end.md#a-catalog-item-instead-of-a-new-skill)).
- `install --catalog` writes `--packs catalog` into the memory server's entry (every host with an
  installer entry), `--no-catalog` takes it out, a re-install keeps it, and `doctor` names a flag that
  was removed by hand ([install](docs/install.md#the-catalogs-tools-optional)).
- The security pack's `security-advisory-triage` description now also names a hacked package and asks whether
  your projects and servers are affected or vulnerable.
- **Set up a project with one sentence.** With the Claude Code plugin, tell your agent "set up the
  agent-daemon-memory plugin": it shows a short block and adds it to the project's `CLAUDE.md`, saying
  when to search memory, plan, verify and wrap up, for the features you have. The same sentence updates
  it; ask to remove it any time. Only the bytes between its markers change, lines you added there go only
  if you say so, and your user-level instruction folders are never written. `packs project-setup` shows
  the block without writing, `packs project-apply` writes it ([install](docs/install.md#set-up-a-project)).
- `doctor` shows the block's state (`project.block`) and `uninstall` says where a block stays.
- The memory skill's description starts with the setup request and no longer lists the tool names. The
  setup section ships in the Claude Code plugin only.
- A rule accepted from a wrap-up is now placed before a marked block that follows its section, not after
  it. `stripManaged` also strips the setup block.
- Catalog, read side (nothing in it is reviewed yet, so it lists and finds nothing): `catalog/` holds the 36 content pack items with a build and a check, and the npm package and the host plugin trees carry the built data. New: `catalog start|find|show|browse|list` (read-only), `catalog detect|suggest|profile` (what your project is built with, the bundles that fit and the command you would type), four read-only MCP tools that are off unless you set `packs config catalog.serve=on` (or start the server with `--packs catalog`), the `catalog-guide` skill the agent may pick and the typed `catalog-find`, and a line for it in the project block. The default tool list is unchanged. See [docs/catalog.md](docs/catalog.md).
- The catalog's search index and item text ship gzip-compressed (`postings.json.gz`,
  `shards/<category>.jsonl.gz`), which takes about three quarters off the disk size. The caps are 8 MiB on
  disk and 16 MiB unpacked, and a damaged or oversized compressed file is refused
  ([shipped files](docs/catalog.md#shipped-files)).
- Catalog safety checks: every invisible code point is refused, so are more spellings of the served
  item's header and frame and a line break in an agent item's `tools` or `model`, and the release check
  compares the router's grep files with a rebuild.
- Self-protection now stops an agent from running `packs off`, a loosening `packs config`,
  `packs handoff rm|config` and `packs map accept|adopt`, and judges the `packs`, `report` and `catalog`
  scripts of a plugin or the package as those commands, so `report --purge` cannot go round it
  ([self-protection](docs/rules.md#self-protection)).
- Fix: on Windows, self-protection missed a protected folder in a Bash path put together from `~` and parts.
- API version 3: `createMemory().catalog` has the read functions `detect`, `recommend`, `bundles`, `search`, `list`, `plan` and `status`, and `install`, which only your own terminal passes ([docs/api.md](docs/api.md)).
- The personal-content lint also reads `catalog/` and `.jsonl`, `.tsv` and `.txt` files, finds a private term inside a hyphen, underscore, camelCase or otherwise joined name, and keeps the `catalog-` prefix for the catalog's own skills.
- The preview packs' 25 typed recipes now end by handing lessons to wrap-up.
- Fix: the work-mode section of the preview packs' presets showed a template expression where the five work modes belong.
- Catalog quality checks: trigger sets for every item, a steal check, a check that a changed description
  keeps the words of its item's requests, and a query bank with fixed gates
  (`scripts/catalog-eval.mjs`, a step of `ci:local` and of the nightly run), a collision check, canary
  renders, size caps, third-party notices with a [credits page](docs/catalog-credits.md), and a release
  check that refuses unreviewed, unattested or unmeasured content
  ([catalog](docs/catalog.md#search-quality)).
- Catalog items added (36, the content pack items, same ids): agent-craft: bake-off, nudge-loop;
  build: refactor, safe-scripted-edits, spike, tidy; debug: incident; discover: adopt-repo,
  backlog-grooming, competitor-teardown, recon, research; frontend: figma-page, ui-build; record:
  bearings, docs-update, long-run-continuity, session-docs-sync, wrap-up; review: audit-sweep,
  final-review; security: security-advisory-triage, web-app-security-patterns; ship: commit-ship,
  git-accident-recovery, git-etiquette, preview-share, server-change, server-ops-safety, ship-it,
  spend-guard, worktree-lifecycle; workspace: windows-safe-commands; writing: layman-debrief,
  progress-check, stakeholder-message.
- Catalog items added (629) and changed (the 36 above, each with a newer text than its pack; the packs keep
  theirs), in 22 categories, and 63 bundles beside the first three. The query bank grows with them to 2,216
  rows. The sub `marketing/conversion-and-analytics`, which no item uses, is gone.

## 3.5.1

The first `latest` release: 3.5.0 (the packs release) plus the follow-ups since. Upgrade with
`npx agent-daemon-memory install`. The highlights come first; the details follow under Details.

### Highlights

- Faster Stop on Windows: the verify fingerprint's git calls start as soon as the hook has read its payload, through verify-stop's own gates, so a Stop with stopcheck off or a read-only or plan-only mode runs no git.
- Self-protect reads script files: a small script the line runs (`bash x.sh`, `node x.mjs`, `python x.py` and the like) is judged, as is one written earlier on the same line, and a path built from parts (`D=.cl; rm -rf ~/${D}aude`) is judged with the known parts filled in. Both only deny; ordinary scripts are not asked about.
- Plan gate follow-ups: where the host cannot ask, plan-only's line is shown once per session and counts like the ask, and the gate's record follows the repo's base, so a branch switch or rebase starts the nudge over.
- Deflaked tests: the timing tests no longer depend on a fixed wall-clock budget, so they stay reliable on a loaded machine.
- Nightly seam fixes: the self-protect tests assemble the other host's folder name in the test and run Linux-only cases only on Linux (a macOS /tmp is a link).

### Details

- **Self-protect: script files and paths built from parts.** A script the line runs (`bash x.sh`, `sh ./x.sh`, `./x.sh`, `source x.sh`, `. x.sh`, `python x.py`, `node x.mjs`, `perl x.pl`) is read when it is a small file (64 KB or less) and judged: a shell script's lines as the line's own commands, other code by the delete-beside-a-protected-folder rule. A script written earlier on the same line (`echo … > x.sh`, a heredoc into a file, `tee`) is judged by what was written. A path built from parts on the line (`D=.cl; rm -rf ~/${D}aude`, `printf -v p '%s' ~/.claude`, `p=$(echo ~/.cl)aude`) is judged with the known parts filled in. Both only deny: ordinary scripts and commands are not asked about.
- Faster Stop hook: the verify fingerprint's git calls now start as soon as the hook has read its payload, so they run while
  the rest of the hook loads instead of after it. Same calls, same fresh index; a start the Stop never uses is cancelled. It goes through verify-stop's own gates
  (`shouldFingerprint`), so a Stop with stopcheck off, a read-only or plan-only mode or a too-big folder runs no git.
- Fix (tests): two flaky timing tests are reliable. The handoff "many planted files" case no longer depends on the 150 ms look-through budget of `latestFor` (now a `budgetMs` option, default unchanged), and the 1 MB scan test in the security dialog suite judges growth against the same shape at a quarter of the size. Other hard wall-clock limits under 500 ms now take the best of three runs scaled by the machine's load.
- Plan gate follow-ups: where the host cannot ask, plan-only's line is shown once per session and an ignored one counts like the ask (tested); the gate's per-session record is now bound to the repo's HEAD (read from `.git`, no git process), so a moved base (branch switch, rebase) starts the nudge, ask and ignored-count over, while plain commits, no git or an unreadable HEAD change nothing.

## 3.5.0 (beta)

The packs release on top of 3.4.1: the plan, handoff and project map packs, skill evolution (E1 to
E4), a harder self-protect guard and a faster Stop hook on Windows. It goes to npm `beta` only;
`latest` does not move. Upgrade from 3.4.1 with `npx agent-daemon-memory@beta install`. The
highlights come first; the details follow under Details.

### Highlights

- New (plan pack): before a big change the agent writes a short plan (goal, files, checklist,
  acceptance criteria, risks). You approve it with one typed line and a code only your own terminal
  can send, and an edit to the plan voids the approval.
- New (plan review, Claude Code only): two read-only reviewer agents check the written plan, at most
  two rounds. In plan-only mode, approving needs a review round of the current version or a typed
  waiver.
- New (plan gate): a one-time nudge at the first large product-code write with no approved plan, a
  drift line for a write outside the plan, and in plan-only mode a Stop step that blocks once per
  session. `plan.gate` sets how strict it is, and turning it down asks for your code.
- New (handoff pack): a new session shows one line about where the last session in this worktree and
  branch stopped (branch, changed files, verify result, plan progress, drift from git). A facts-only
  draft is written at the end of every session with no review or typed command; notes are added only
  after you accept them.
- New (project map pack): `docs/architecture.md` becomes a short guide for the agent, in up to five
  sections that are each tied to the files they describe. It is written only by a wrap-up proposal
  you review, and `packs map adopt` turns an existing architecture doc into one.
- New (project map drift): the plugin notices when files a map section describes have changed and
  names only those stale sections in the end-of-session brief.
- New (skill evolution, E1): a small local log of which skills fire (hashes and skill names only,
  never your prompts), and an end-of-session block of lessons the project keeps coming back to. Both
  stay on your machine.
- New (skill evolution, E2 and E3): a change to a skill is checked against trigger test cases
  before it is applied and refused when it makes things worse. A near-duplicate new skill becomes an
  edit of the existing one, and new skills are capped at 3 a week.
- New (skill evolution, E4): web research for skill proposals exists but is off by default and
  nothing is fetched unless you turn it on. A skill is retired only by usage rules, and nothing
  applies without your review.
- Security (self-protect, rounds 1 to 5): the guard now stops many more ways to delete or lock the
  hosts' config folders (globs, links, run-time built targets, `git clean`, archive and `rsync`
  removals, `chmod`, `chattr`, `setfacl`, functions and aliases). It only denies: everyday deletes
  whose target is known only at run time stay allowed, with no new prompts.
- Changed (Stop hook speed, Windows): a Stop starts far fewer git processes (4 instead of 7, with 3
  in sequence), so it finishes sooner on Windows. Fingerprints are unchanged.
- Changed (wrap-up load): at most 3 proposals of a kind other than learning are kept per session,
  lowest risk first, and the review says what was dropped.

### Details

- Changed (tests): the Windows Stop hook latency budget is 500 ms (was 400; the in-suite allowance goes from 360 to 560 ms of work). A Stop still starts up to four git processes, at 50-80 ms each on Windows, and measured 375-521 ms of work after both speed-ups. Linux and macOS budgets are unchanged.
- Fixed (plan gate, PL3): the gate on a write now looks the project up read-only (`memory/project-lookup.mjs`), so a write's tool.before no longer loads the project registry's writer and its lock; it finds the same project and never writes the registry. The nightly seam tests the packs-2 lanes could not run in an agent shell are green again (their expectations now count `plan-review` on its one host, `skill-evolve` on both hosts and the Stop fingerprint's three git calls; the retire probes use skills a retire rule allows; the 45-70% overlap fixture no longer trips the trigger dedupe).
- Security (self-protect, round 5): `git --work-tree` / `GIT_WORK_TREE` and `:/` count for `git clean`; `bsdtar --remove-files`, `7z a -sdel` and `rsync --remove-sent-files` count as deletes; `chmod 000` / `a-rwx` on a protected folder itself, `chattr -R` or `+i`, `setfacl -R` and `install -d -m 000` on one (directly, through a link, or by a glob over links) are denied, as is `find -exec chmod` in a folder holding such a link; `$1`… also follow `shift`, `for x; do` and the calls of a simple function that deletes. Everyday uses stay allowed. Also: chmod modes are parsed (`0`, `00`, `u=,g=,o=` and other modes that leave the owner without read), `install` modes in every spelling (`-m0`, `-dm000`, `--mode=0`), and a function (any body) or alias the line defines with a delete or permission verb, called on a protected folder, is denied.
- New (skill evolution, E4, web research and retire; completes the skill evolution part, E1 to E4; off and local only by default, nothing is fetched): `evolve.research=web` (a loosening: the dialog code) lets a skill proposal carry up to 3 web `sources` (`{ url, facts }`), found by the agent with the host's own fetch tool when the user types the new typed-only `skill-evolve` skill; the plugin has no fetch code and the skill pre-approves only the plugin's own `skills_insights`, `wrapup_brief` and `wrapup_submit`, never the fetch tool. A proposal with sources is refused unless the switch is `web`, at submit and again at apply, and then needs https on a public host name (no localhost, internal or single-label name, no address of any kind, credentials, query string or odd port), facts in the agent's own words, no quotation over 25 words, no common shell command form (a defence-in-depth check; you review every proposal), every url cited in what it adds, and no powers; the sources are signed with the record and shown in the review. A `skill-retire` proposal is now accepted only from the vote rules (5 or more fires in 90 days with a net negative vote, no fires in 90 days by a log that old, or the covered code gone for a project skill), never on the model's say-so. Nothing applies silently: the evolve code cannot reach the apply engine, the review or the review token (import-graph test). Final counts asserted in one test: 15 of 15 typed commands (web research is a skill, not a command), 6 tools. This is the last part of the evolve pack; the release version is the owner's call, and the notes above (E1 to E3) ship with it ([docs/skill-evolution.md](docs/skill-evolution.md), [docs/security.md](docs/security.md)).
- Security (self-protect): older delete paths to the hosts' config folders are stopped: a caret glob class (`.[^.]*`) is read like `[!.]`; `$@`, `$*` and `$1`…`$9` are judged as the words `set --` or `sh -c '…' NAME` gives them (and find handing `{}` to such a shell in a folder holding a link to a protected folder); `xargs -a` on a line that names one; `git clean -f` on one (by path, `-C`, or the folder the line is in), `tar --remove-files`, `zip -m` and `rsync --remove-source-files` reading one; code whose strings delete next to a protected folder's name; and `chmod`/`chown`/`chgrp -R` on one. Everyday uses (`git clean -fdx` in a repo, `tar --remove-files` on build output, `chmod -R u+w build`) stay allowed.
- New (skill evolution, E3, dedupe, a listing budget and a weekly cap for new skills; local only): a new-skill draft whose own trigger phrases already fire an existing project or user skill (at least half of them, by the same word-overlap scorer as the trigger gate) is now rewritten into an **edit** of that skill, beside the existing overlap rule, and goes through the trigger gate like any edit. The skills the wrap-up creates share a combined **1,500-character** listing budget (name + description + when_to_use; with the plugin's own 5,000 that stays under the other host's roughly 8,000): a new skill that would go over is refused with "retire or merge one first". At most **3** new skills are applied in any 7 days. Both limits are checked at submit and again at apply, and are off with the packs. The 30-generated-skill cap and `evolve.frozen[]` are not built (decision D12). The wrap-up registry gains a `dedupe` phase for a pack's augment row ([docs/skill-evolution.md](docs/skill-evolution.md)).
- New (skill evolution, E2, trigger evals and a regression gate; local only, no model, no network): a change to an existing skill is now checked against a small eval set of prompts the skill should and should not fire for, **at submit and again at apply**. The change is refused when the test-split score falls, when a case that passed now fails, or when it would make the skill fire for another skill's prompts; the refusal says which. By default the set is **synthetic** (phrases of the skill's own description, and of other skills' descriptions for the should-not-fire cases): no prompt you typed is read, and real-prompt cases are used only with `evolve.log=snippets`, scrubbed, and ignored again once the opt-in is off. A set is at most 30 cases split 60/40, sealed in the ad root under `memory/skill-evals/` (never in the repository, never exported, removed by forget and purge). `packs skills seed <skill>` stores a set and `packs skills eval [<skill>]` scores it. The report is stamped into the signed proposal and recomputed at apply on the files as they are then, so a forged or stale report changes nothing; a check that cannot run, or a skill that cannot be found, refuses. Real-prompt cases are removed from the stored sets once the snippets opt-in is off, and only the evolve pack may stamp the `gate` field. Stated limit: a word-overlap proxy, not the host's real triggering. The wrap-up registry gains a `beforeApply` phase for a pack's augment row (a last check before the write, fail closed) and a resolve check may stamp a named `gate` field into a proposal ([docs/skill-evolution.md](docs/skill-evolution.md)).
- Security (self-protect): deletes that reach the hosts' config folders another way are stopped too: a glob that can match one (`rm -rf ~/.c*`, `~/.claud?`, `~/.[cC]laude`, extglob groups), checked part by part against the protected folders and never expanded on disk; a delete through a link to one, a link already on disk (resolved through its real path) or one made earlier on the same line (`ln -s ~/.claude /tmp/x && rm -rf /tmp/x/`); and `find … -delete` on either. Deleting or moving the config folder itself (`rm -rf ~/.config`, or the folder `XDG_CONFIG_HOME` names) now asks. A pattern too large to match, or a check that fails on a delete, now stops the command instead of letting it run; a glob over a link on disk (`/tmp/l?/`), a link to a link, `ln -t DIR` and `ln -s T DIR/`, a target built at run time whose visible part names a protected folder (`$(echo ~)/.c*`, a `for` loop's words, a here-string into `xargs rm`), globstar `**`, and `trash` / `gio trash` are judged the same way. A delete whose target the check can't work out (input from a pipe, a here-doc or `while read`, an array, a `$(…)` or backtick substitution, `~+`/`~-`, a folder lost after `cd -`, `popd` or a `cd` into a glob) is denied when the line names a protected folder, the folder holds a link to one, or the target's fixed start can reach one (otherwise it stays allowed, as before: no new asks on everyday deletes); `find -L` and `-exec rm {}/`, `rsync --delete`, `ln -st`, and code calling `rmtree` (or the like) on a named protected folder are judged too, and changes to the packs' plan-gate state ask.
- Changed (Stop hook speed, Windows, part 2): the handoff draft's `git status` starts in the background at the start of the Stop (a step row's new `prefetch`), so it overlaps verify's fingerprint. A steady Stop now runs 4 git processes, 3 of them in sequence (was 7 in sequence); a prefetch the Stop never used is killed so it cannot hold the hook open. The fingerprint still starts from `read-tree HEAD` (a fresh index, so every file is hashed; seeding from the user's index would carry its assume-unchanged and skip-worktree bits). The no-git repository lookup now leaves to git a `core.worktree` or `core.bare` config, a `.git` owned by another user (not Windows), a bare-looking folder on the way, and a filesystem boundary without GIT_DISCOVERY_ACROSS_FILESYSTEM; the index reader also gives up on a sparse index.
- Changed (Stop hook speed, Windows): a Stop starts fewer git processes (each one costs 50-80 ms on Windows). The handoff snapshot reads HEAD and the branch from one `git status --porcelain=v2 --branch` (was `rev-parse HEAD` plus `status`); the repository folders come from the files of a plain `.git` folder, with git asked only for worktrees, submodules and anything unusual; verify's tree fingerprint reads its temporary index in JS instead of running `git ls-files` (index versions 2-4; a split or unknown index still asks git); git's resolved path is cached per PATH. A steady Stop goes from 7 git processes to 4, the verify-Stop no-match path from 3 to 1. Fingerprints are unchanged.
- New (plan pack, PL3: the plan gate): a write-time nudge, once per session, at the first product-code write that crosses a plan threshold (6 files, a config or schema path, 2 packages, or 300 changed lines a Stop measured) with no approved plan, with the reason in the line; one drift line for a write outside an approved plan's file list. In plan-only mode the first product-code write with no approved plan asks once (never a deny: a nudge where the host can't ask), and the new `plan-stop` Stop step (after verification's) blocks once per session when a threshold was crossed, never inside `stop_hook_active`; in other modes Stop only records the line count and prints nothing. `plan.gate=block|auto|warn|off` (sealed: warn and off ask for the dialog code), `plan snooze`, and an ignored-nudge counter that makes `packs status` offer to turn the gate off after 3. Fails open everywhere ([docs/plan.md](docs/plan.md#the-gate)).
- New (plan pack, PL2: plan review, Claude Code only): the `plan-review` skill runs two read-only reviewer agents (`plan-reviewer-tech`, `plan-reviewer-product`; Read, Grep and Glob only) on the written plan, and `plan_write` gains the action `review_record`, which records one round of their findings with its own seal (purpose `plan-round`) bound to the plan and the version it reviewed. At most 2 rounds per plan (a third is refused); after round 2 with a critical or high finding still open the outcome is `escalated`. An amend of a hashed field leaves no matching round. In plan-only mode on Claude Code, `plan approve <code>` now needs a round of the current version, or the typed waiver `plan approve <code> no-review`, which is recorded in the plan and in the sealed approval. `packs plan review` shows the rounds in your terminal. Codex gets no reviewer agents and no `plan-review` skill ([docs/plan.md](docs/plan.md)).
- New (project map pack, M2: drift and the brief block; completes the map): the plugin now notices when the files a map section describes have changed. A section is stale when the files its anchors cover changed since the map was last recorded; the check is deterministic (no model) and works on file contents, so a rename, a delete and an edit are told apart, and a squash, a rebase, an amend or a shallow clone gives a plain answer and never an error. The end-of-session brief gets a "project map: stale sections" block of at most 1,500 characters that names only the stale sections and what changed (nothing when no anchored file changed), so the agent patches those and leaves the rest (at most 3 map proposals per session, inside the existing limit); `packs map check` lists them; the session-start line adds `may be stale: modules` when it applies. Git runs only through the same safe wrapper as the other packs ([docs/project-map.md](docs/project-map.md)).
- Security (self-protect): the hosts' default config folders in the user's home, and `~/.config`, stay protected when an environment variable names another folder for them. Before, the variable (which a project's settings can set for the hooks) moved the protection away from the default folder: deleting it, changing the plugin and session files in it, or writing a startup file under `~/.config` was not stopped.
- New (skill evolution, E1L, local research evidence; local only by default, nothing leaves the machine): the session-end brief gains a "skill evolution" block of at most 2,000 characters built from this machine only: the lessons the project keeps coming back to (3 or more learnings, corrections or skill lessons over 2 or more sessions in 30 days, clustered by word overlap), the repo files they touch (the learnings' file tags first; wrap-up learnings carry none, so it falls back to the files the sessions' briefs say were touched and says "no file evidence"), verify results for those sessions and the closest existing skill with a create, edit or retire hint. A skill proposal that cites a cluster is checked at submit, in any YAML spelling and, for a change, on the file it leaves (refused for `allowed-tools`, hooks, scripts and inline shell; an uncited proposal keeps the loop's flag-and-store): the cluster must be one the brief showed, it must carry provenance (`version` and `metadata` with the cluster id, counts and date) and a change must raise `version`, and at most 2 such proposals wait for one session. Apply says what the provenance records. `evolve.research=off` removes the block. Nothing else about review, apply or undo changes. The wrap-up brief builder accepts the packs' brief blocks (`src/packs/brief-blocks.mjs`). `docs/skill-evolution.md` and `docs/session-end.md` have the details.
- New (skill evolution, E1, the usage log and the skill index; local only by default): the plugin now keeps a small log of which skills fire, so the next steps can learn from what actually happens. **It stores hashes and skill names only** (a 12-character hash of the session and of the prompt, the skill's name and version, a count, a source such as `tool`, `slash` or `read`), at most 200 bytes a line and 2 MB a month, in `<ad root>/memory/skill-usage/<project>/`, never in a repository, and **never the prompt text** unless you opt in with the sealed `evolve.log=snippets` (a loosening: the dialog code). `evolve.log=off` writes nothing at all (`packs config evolve.log=off`, no code needed). It sees a Skill-tool call, a typed `/skill` and the model reading a `SKILL.md` (Claude Code; the read goes through Claude Code's own `Read(**/SKILL.md)` hook filter, so on 2.1.176 or later other reads cost nothing; before 2.1.85 the filter does not exist and the hook starts a process on every Read, which `packs status` now says), and a typed `$skill` on Codex. Session start builds an index of the skills the project can see (names and trigger words only), and the prompt hook only reads it: a prompt that scores high against a skill's description when nothing fired is a `miss`, a correction within 3 turns of a fire is a `corr`, and votes are computed when read from the log and verify's results. `packs skills stats` and the read-only `skills_insights` tool show it. Only a skill of the project (in the index, or a `SKILL.md` inside a skill folder) is logged, and `plugin:skill` and `skill` are one. Prompt hashes are salted per install. The hooks' scratch files go at session start (all of them with the log off), with forget, and with any purge. The skill names in `skills_insights` and `packs skills stats` sit under the fixed recorded-data header. The log is in the stores list (forget, purge, export-exclude, uninstall) and one notice at the first session start says it is on. `docs/skill-evolution.md` has the details. Behind it: the wrap-up loop's `overlapScore` now delegates to the shared scorer `src/packs/trigger-score.mjs` and gives the same numbers as before (`overlap-score-parity`).
- Fixed (packs, review follow-up to the handoff reader and the pack tools): a pack tool whose name collides with a core tool (the flow tools and `memory_mode` included) or another pack's is now skipped with one line on stderr instead of stopping the memory server, and the server dispatches only the tools it lists. `handoff_get` refuses when no project folder is bound, the handoff line asks the start's own ad root, and `handoff_propose` takes the brief's session from the call's `_meta.sessionId` (else the server's session id), as `plan_write` does. A replacing wrap-up row must keep the core kind's load limit (counts as non-learning, tier not demoted). With the packs off, a handoff proposal is refused at submit ("handoff needs the handoff pack"), and a pending free-text handoff from before the notes body is marked outdated by the queue's sweep instead of waiting out its expiry.
- New (handoff pack, H2: the zero-touch draft; completes release v-a with H1): a session now ends with no review and no typed command and the next start still shows the state line ([docs/handoff.md](docs/handoff.md)). A `handoff-draft` Stop step (an `after` row: last, runs even behind a block, cannot block, needs 600 ms of the shared deadline, at most four git calls, written atomically) and the PreCompact and `wrapup_brief` hooks write a facts-only draft when the tree or the verify result changed (branch, HEAD, changed files, the verify verdict and the command verify recorded, the failing count); SessionEnd only stamps the end time (no git). The typed command `/agent-daemon-memory:handoff` (13 of 15 typed commands) has `save`, `pin`, `unpin` (done by the prompt hook, so on Codex, which has no Stop hook, `$agent-daemon-memory-handoff save` writes the draft) and `propose`, which uses the new MCP tool `handoff_propose` to store the agent's notes as a pending wrap-up proposal for your review (nothing is applied). `packs handoff list|show|save|pin|unpin|rm|config` (`save`, `pin` and `unpin` are the agent's fallback and the typed skill may run only those; `rm` and `config` refuse in the agent's shell; a pin moves with the latest draft and `unpin` clears every pin of the key; output is screened like the rest; cleanup of records whose branch is gone runs on a draft write; a draft dropped for a surviving secret is counted in `packs status`). The packs' hook rows live in the data-only `src/packs/step-rows.mjs`, which `hooks/step-table.mjs` spreads in.
- New (handoff pack, H1: the record and the reader; part of release v-a with H2): every pack-enabled session start now shows one line about where the last session in this worktree and branch stopped (`handoff 2h: feat/x, 3 files, verify red (2 failing), plan 3/7, 1 ahead; handoff_get`), with a drift verdict computed from git under a 700 ms deadline, and the new read-only MCP tool `handoff_get` returns the detail under the fixed header ([docs/handoff.md](docs/handoff.md)). A record (`src/packs/handoff/`) holds only facts the plugin collected (no model text), is stored outside the repository per worktree and branch with the agent-side MAC (a tampered one is refused), expires (3 days at start, 7 readable, 30 deleted, 5 per key, branch gone or diverged), and carries notes only after the user accepted a wrap-up proposal. Changed: the wrap-up `handoff` kind is now the notes object as JSON (it replaces the free-text body, which is refused with a reason); the model is told the new shape; accepting it adds sealed notes to the latest draft and undo removes them. Review fixes: "latest" is the newest record that verifies (a planted file name cannot hide it), reads never change the store, session start only reads, matching uses hashes of the real branch and common git dir (so repositories under the home folder and scrubbed branch names match), instruction-shaped names are withheld, `unknown` is not fresh on `/clear`, only the handoff pack can replace the handoff kind, the dead free-text apply is gone, and a proposal made by `handoff_propose` records its branch and repository (as hashes) and is refused when accepted on another branch (the place carries the plugin's agent seal, so a model-written one is refused; every unverifiable file of a key is removed when a draft is written, a newer version's records excepted; drift gives each git call half of what is left). No draft is written yet in this part: the end-of-session draft comes with H2.
- Changed (packs foundation, P0.3, the wrap-up load; D6): at most 3 proposals of a kind other than learning and recurring-mistake are kept per session (a skill, a doc, a handoff, a memory-file or memory-stale line, a pack's kind; learnings and recurring mistakes do not count, and the global 8 stays). The schema text and the `wrapup_submit` description now tell the model. Each proposal is first checked on its own (invalid, a secret, excluded, rejected before, already waiting), then over the 3 the lowest-risk survivors are kept (tier A, then B, then C, a flagged one after the clean ones; the order breaks ties within a tier) and the rest are dropped with a reason, their titles and kinds (nothing else) noted in the session's state, and the review header says "N proposals were over the per-session cap" with the newest 8 titles neutralised, one line each. The count is a per-session counter in state (clearing old records gives nothing back), and the brief is closed before the submit's first await, so two parallel submits on one brief cannot each take the allowance, and a typed (user-run) wrap-up has an allowance of 3 of its own (the global 8 per session stays shared between automatic and typed runs: a known limit). The counters (`submitted`, `submittedOther`, the pass record, the overflow list) are written even when a store fails partway, so records already stored are counted. A kind row's `counts` says which cap a pack's kind counts against. Review prints a `By pack:` digest line before the rows (a pack's kinds under its name, core kinds by family) and `b <pack>` picks that pack's tier A and B rows on the current page (it says how many are on other pages). The 14-day expiry (restorable for 7 more, swept lazily on the list and at session start) was already there for every kind; it is now pinned for a pack's kinds by `wrapup-expiry-14d`. The wrap-up test helper `submitVia` sends a list with more than 3 such proposals in several sessions of three. The tool-list and wrap-up kind goldens changed for the new schema and tool text only (the core kinds' rows are unchanged).
- New (project map pack, M1: the map, adopting and accepting it; drift checks come later): the project map is `docs/architecture.md`, a short architecture guide for your agent with up to five sections (modules, entry points, flows, conventions, where to change), each tied to the files it talks about by a marker line (`<!-- map:section id=modules anchors=src/hooks/ -->`) ([docs/project-map.md](docs/project-map.md)). It is written only by a wrap-up proposal you review: the map pack adds a lint to wrap-up's doc proposals for that one file (`src/packs/map/`), and **an anchor that is not a tracked file refuses the proposal, with the reason**, as do an oversize doc (8,000 characters, 600 tokens a section), a stray HTML comment and a list item with no path inside its section. Applying it in your review accepts the version you applied (a seal made with your key, only with the review token) and rebuilds the index. **After a pull or a hand edit the line at session start stops until you run `packs map accept`** in your own terminal: it shows what changed, asks, and refuses from an agent's shell or under an agent. The new `map_get` tool (read-only; every answer is labelled and wrapped as data) and the typed `map` command (`init`, `check`, `adopt`, `accept`) are the agent's side; `packs map lint|check|index|init|accept|adopt` are yours. If you already have a `docs/architecture.md` or `ARCHITECTURE.md`, `packs map adopt` turns it into a map in one step: markers added in front of the headings that name a section, no other text changed, applied through the review apply and accepted. The first session start in a repository with no map says so once. `packs status` and `doctor` show where the map stands. A reviewed edit seals the map only when you saw all of it (a new doc, or an edit of the version you accepted); `packs map accept` and `adopt` print the whole change with control and bidi characters escaped; `map_get` serves only one-line summaries until you accept. Internal: wrap-up's apply gives a pack's post-apply step a named operation (`sealMapAccepted`) that it runs with the review token, never the token; `src/packs/map/index.mjs` loads the lint lazily (about 30 ms off the prompt hook).
- New (plan pack, PL1: write, check and approve a plan; the nudge, the gate and the plan review come later): before a big change the agent writes a short plan (title, goal, files to create or edit, checklist, acceptance criteria, risks) with the new `plan_write` tool (`submit` or `amend`; no approve or bypass action exists) and reads it with `plan_get`. Lint runs on every write: no files, no acceptance criteria, a path outside the project or a new file named by a pattern refuse the plan; a missing `edit` file or a missing folder is a warning. You approve with one typed line, `/agent-daemon-memory:plan approve <code>` (Codex `$agent-daemon-memory-plan approve <code>`), where the code is a keyed code the plan shows (like `abcde-12345`: an HMAC of the plan's hash under the agent key, so a hostile plan cannot be ground to share it), sealed with your own key by the prompt hook and refused from an agent's shell, for a prompt nobody typed, for a code that is not this session's current plan, or with the packs off; the reply echoes the title and the counts, and warns (never refuses) when another agent process runs above the session; `/agent-daemon-memory:plan status` is answered by the hook for you alone on Claude Code (the prompt is blocked, so the model never sees the plan or the code; it shows every file, step and acceptance item, and says what it could not show; on Codex it only points at `packs plan`), and tool answers, context and the session-start line carry no code; a forged or copied approval does not verify, and an amend of the title, goal, files, checklist or acceptance voids it while ticks, notes and risks do not. The plan's session id comes from the host (Codex `_meta.sessionId`, Claude Code's `CLAUDE_CODE_SESSION_ID`); with none, `plan_write` refuses. New typed command `plan` (13 of 15), the model-invocable router skill `plan-change` and the typed skills `plan-write` and `plan-track` (Claude Code plugin and Codex), `packs plan`, and one plan line at session start. The size score (`plan/score.mjs`) ships with its tests for the gate to use. Registry-driven: a pack's `typed`, `tools` and `skills` fields now feed the typed commands, the MCP tool list and the skill builds, and the prompt hook loads the pack's user-only typed handler by name. See [docs/plan.md](docs/plan.md).
- Fixed (security review follow-up to the signing-key race fix): the key creator's cleanup. Removing the temp name after a link is best effort (retried on Windows' EBUSY/EPERM/EACCES, then let go), and `ensureAgentKey` sweeps `pack-agent.key.*.tmp` that is older than 30 s or still hard-linked to the key, so a locked removal or a crash can't get the agent key refused for good. A stale heal lock is taken by renaming it to a unique name (a folder works too), an unfinished key (only hex characters, fewer than 64) that is older than 30 s is healed under the lock after a copy is kept as `memory/<key>.invalid.<ms>` (the copies are never exported, are listed by the uninstall and removed by a purge; a secret written another way, such as uppercase hex or a trailing note, is never replaced), `ensureAgentKey` lists `memory/` only when the key is new or has a second name, and a failed no-link write removes the file only if it is still the one that writer made.
- Fixed (packs foundation, session-start group): taking over a stale `wx` marker (a second `compact` in the same session) is atomic: the marker is renamed to a unique name, the one renderer that wins the rename makes it again with `wx` and claims the start, and the renamed file is removed (before, two renderers could both take it over and both render). A fresh marker caught by the rename is put back.
- Fixed (packs foundation, session-start group): the stale-marker takeover could still let two renderers claim one start (an intermittent CI failure of the two-process race test, "exactly one renderer claims: 0,0,3"). The rename-then-`wx` takeover left the marker's name empty for a moment, so a late renderer's plain `wx` claimed next to the one that took it over, and a renderer that renamed a marker another had just made fresh opened the same gap again while it put it back. The takeover now never removes the marker: one renderer holds a `<marker>.take` lock (`wx`, holding `{pid, time}`; a lock whose pid is dead is cleared at once, any other after 10 s), looks at the marker again, and refreshes its mtime in place. Every other renderer finds the marker fresh, or waits about 100 ms for the lock and then fails open and claims (a possible second banner is better than a lost group).

## 3.4.1 (beta)

A security release on top of 3.4.0, from a full audit of the guard, the verify pack, memory and
wrap-up, flows and the installer. It goes to npm `beta` only; `latest` does not move. Upgrade from
3.4.0 with `npx agent-daemon-memory@beta install`. The highlights come first; the details follow
under Details.

### Highlights

- Security (self-protect): the guard is harder to turn off or walk around. The user's switches are
  sealed, every loosening (`protect off`, a looser `verify config`, registering an `AD_ROOT`) asks
  you in your own terminal and warns that an agent may be behind the request, and long, computed or
  history-changing shell commands are judged instead of waved through. Long and oddly blank-padded
  commands no longer hang the hook (every scan is linear), and a word built at run time (a `$`,
  brace or glob standing directly where a command is) now asks.
- Changed (plugin-only installs, Claude Code): the read-only work mode now also asks before a write
  on a plugin-only install (no setup step run), the same as on a full install.
- Security (signing keys): when many processes created a signing key at once (the wrap-up key, the pack agent key), more than one could win and return different keys, seen on a loaded Windows runner. The shared creator now has exactly one winner and nothing renames over it.
- Security (session-end learning): a change to an existing skill is now screened on the file it would leave, so an edit can no longer add `allowed-tools`, an inline shell command or another power through a YAML spelling the line patterns did not know, or by splitting it across edits.
- Fixed (memory store): the read-only version check a hook makes no longer deletes the store's `-wal` and `-shm` files by path, which could lose the first commit of a store being created at the same moment.
- Security (verify): the repo's own commands run only after you trust how the repo runs, in your own
  terminal; the Stop check and the trust gate cover more cases, and verify's git calls ignore
  repository-supplied filters, hooks and attributes.
- Security (memory and wrap-up): secrets are redacted more reliably, memory files are checked more
  strictly (links, parent folders, write-time re-checks), and a non-user note can no longer pass as
  an instruction at render time.
- Security (flows and installer): a flow run can no longer redirect the workspace's git or write
  through `.git`, submodule or escaping-link paths; apply and undo refuse them; the installer
  verifies its guard copy file by file and keeps its backups owner-only.
- New: the `packs` command (`packs status`, `packs off`, `packs config`), the typed
  `/agent-daemon-memory:packs` command and a doctor section for packs. No pack sends a session line
  yet, so nothing else shows.
- CI: pull requests and pushes to `main` run one quick job; the full matrix (three operating systems,
  two Node versions, install e2e, flows) runs nightly and on dispatch. `npm run ci:local` runs the
  tests on your machine, and no test run can touch your real home folder.
- Internal (pack foundations): groundwork for packs (signers, a record store, settings, an
  untrusted-text wrapper, the session-start group, the wrap-up kind registry). Nothing else changes
  for users yet.

### Details

- Fixed (release blocker for 3.4.1, security): the signing keys (`wrapup.key`, `pack-agent.key`, the wrap-up root id; also seen on ubuntu when the wrap-up signer and the seal creator raced) could end up with more than one winner when many processes made them at once; seen on a loaded Windows runner, where 3 of 12 racers returned different `wrapup.key` values. The shared creator decided "no file" with a read and then asked "does it exist?" again; a winner's link could land in between, and the heal step then renamed the racer's own key over the winner's. Now "absent" is only what the failed read said, nothing renames or copies over a file that may be a winner, a zero-byte file is healed under a lock that re-checks it, and where hard links are refused the value is written with an exclusive open (written whole, fsynced) and readers wait for the expected shape before taking it. `ensureAgentKey` also waits out the moment a winner's temp name is still linked. New stress tests: 24 racers over several rounds with the link injected to fail, on every platform.
- Security: a change to an existing skill in the session-end loop (`skill-update`, `skill-lesson`) is now screened on the file it would leave, not only on the pieces of its edits. Before, an edit that turned `description` into `allowed-tools`, a YAML spelling of a power key the line patterns did not know (`&k allowed-tools:`, `!!str allowed-tools:`, `? allowed-tools` with the value on the next line, `{allowed-tools: Bash}`, `"allowed\x2dtools":`, a key and its colon on separate lines), or an inline shell `!` split from its command across two edits added a power that nothing flagged, and the proposal could be applied. Now the screen applies the edits to the skill's current text, reads the result's front matter and flags every power, unreadable front-matter form and inline shell the file did not have before ("a skill that adds ..."); a flagged proposal can never be applied. A power the file already had is flagged when its value changes too (`allowed-tools: Read` made `Bash`, a changed hook command, an inline `!` command swapped for another), as is a power in a second `---` document or a later `---` block. The same key spellings are flagged in a new skill (`skill-new`). The check runs at submit, at a review edit and again at apply.
- Fixed (memory store): the read-only version check a hook makes (`schemaState`) no longer deletes the `-wal` and `-shm` files by path. A process that opened the store between the check and the delete, typically the detached job creating the store for the first time, could have its commit lost when another reader was open at its close: the store then stayed empty with the job gone and nothing logged, and captures waited in the journal until the next 5-minute upgrade window. The cleanup is now a read-write open that only reads and closes at once, so SQLite removes the files itself when no other connection is open. (This was the rare `plugin-remember` CI flake, "the detached store creation never finished".)
- Fixed (packs foundation, session-start group; nothing user-visible until a pack sends a line): a render cancelled by the tail hook's time cap now also gives back a `wx` marker it took over from an older start of the same session (e.g. a second `compact`), instead of leaving it fresh and refusing the other renderer for up to a minute (`claimPackGroupDetailed` returns `took`). Also: the test that keeps new top-level folders out of pack code now sees a template onto the root (`${root}/locks/foo`) and a folder inside one string; if purge's second removal fails after the key is gone, the result says "key gone, records remain" with the count (and uninstall --purge-data says to run it again). Documented: a record written during a purge may be removed by it, and a hook killed in the middle of a write during a purge can leave a record that `doctor` shows as integrity failed; a later purge or forget removes it.
- Changed (packs foundation, P0.3, wire-up; nothing changes for a user until a pack writes data): the packs' one store list (`src/packs/stores.mjs`) is now used by the real export, forget, purge and uninstall paths, and a test enumerates them (`test/packs-wireup*.test.mjs`). `uninstall` lists every pack store, the key and the settings under "Left on disk" (they are data and stay); `uninstall --purge-data` also deletes the packs' stores, then the key (only when no record is left) and the settings, after the same typed confirmation (its prompt now names them); `report --purge` also forgets this project's records in every pack store, under each key the project has (the key and the settings stay: they belong to the install), and its question says so; `exportStore` and `learnings export` refuse a destination inside a pack store, or at the key or the settings (new `isExportExcluded`, `forgetProjectKeys`). `exportStore` also never writes through a link, and a dangling link into a store is judged by where it points. A record is read back after it is written and checked against the key that is there now (sealing makes one when it is gone); if it does not verify it is sealed again and rewritten once, and one that still fails is left, logged, and reads as integrity failed. Purge removes the records, then the key, then re-checks: a record written meanwhile that no longer verifies is removed, so none is left without its key (no lock). `state/packs` (the session-start markers) is listed with the other pack paths (uninstall report, export exclusion) and removed by purge. The wire-up test now scans pack code for any `memory/`, `state/` or `hooks/` name (a join, a template, an array) and checks a full run's footprint on disk, and purge checks "no record is left" and deletes the key under the same lock, so a record written meanwhile is never left without its key; `forgetProject` removes only a folder of exactly that name (a case-insensitive file system never takes `foo` for `Foo`); a failed removal names the store and the system's reason. No export carries pack data today (they are SQLite or a notes file); the test pins that.
- Fixed (packs foundation, review of the session-start group; nothing user-visible until a pack sends a line): the renderer screens every line once more whatever a pack did (control and bidi characters, block markers, instruction-shaped lines; a line is capped at 200 characters, its short form at 130); a hook that outruns the tail hook's time cap is aborted, so it no longer claims the `wx` marker or marks its notice shown after its output was dropped (and a claim made just before the cap is given back); a start with no session id is keyed by folder and minute only in the plugin's early branch (one of two renderers of a mixed install); a single renderer never claims without an id, so two starts in one folder both show the group; a cancelled render gives back only a marker it created and marks no further notice shown once the cap passed; the settings are read once per render; `packs config a=x b=y` is one sealed write (one epoch step: all applied or none); `packs status` and doctor say "wired, no pack has a line yet" instead of "shows" while no pack has a line, name what else a line needs (recall on, the inject switches), report Codex as not set up when it has no hooks file, and doctor's integrity row agrees with status when the records cannot be read.
- Changed (plugin-only installs, Claude Code): work mode read-only now also asks before a write on a plugin-only install (no setup), as it already did with setup's entry. Before, `/agent-daemon-memory:mode read-only` on a plugin-only install let the next Write, Edit or shell write run without asking (found live, spike S3). It is a `tool.before` row on the plugin's PreToolUse entry with the same words and the same writes as setup's ask (file edits, git writes, shell file changes), it never overrides self-protection, and it stands down when setup's entry is installed, so nothing asks twice. Other modes are unchanged. (packs-2 P0.1b)
- New (packs foundation, P0.3, the session-start group and the `packs` command; nothing shows until a pack adds a line): the packs share one short block at session start (`src/packs/session-group.mjs`, [docs/packs.md](docs/packs.md)). It is a tail hook inside `runSessionStart`, appended after the token budget so it never takes room from the brief: a header of about 55 characters, then one line per pack from the pack's own registry hook (handoff, plan, map, a one-time notice), at most about 500 characters in all. A priority fit drops lines from the tail, then falls back to the last line's short form, and never drops the whole group; the only free text is a branch name or plan title cut to 40 characters through the shared untrusted screen (`untrustedInline`, origins pinned as in `wrapUntrusted`). After `/clear` only a fresh handoff shows; after a compaction one pointer line of at most 120 characters; recall off, a host that takes no injected context, `packs.enabled=off`, `handoff.inject=off` and `map.inject=off` show nothing. On a mixed install, where an older `ad` entry owns session start, the plugin's own early branch renders the group (ours alone, like the wrap-up line), and a `wx` marker (`state/packs/session-start/<hash of session and source>`) keeps a second renderer of the same start from adding it again. New `agent-daemon-memory packs status|off|config` (the launcher verb, `bin/packs.mjs`, shipped as `server/packs.mjs`): `status` lists every switch with its default and the command that turns it off, whether the stored records verify ("integrity failed, key changed"), whether the pack lines can show here, and what Codex does not get; `off` and a looser `config` value are user-only (an agent's shell, no terminal, or an agent process above all refuse; the dialog code is asked once per call) and write the sealed settings, tightening is free. One new typed command, `/agent-daemon-memory:packs` (Codex `$agent-daemon-memory-packs`): it runs `packs status` and sends `off` and `config` to your own terminal (12 of the 15 typed commands). `doctor` gets a packs section: the switches, a settings file whose loosening is being ignored, the records' integrity, and a warning that the pack lines cannot show (an older `ad session-start` entry owns session start, or Codex's hooks are not trusted yet: `/hooks`). Nothing changes for a user until a pack registers a line.
- Security: a general rule asks when a word with a `$`, a brace, a glob (past 64 KB also a backtick or a bracket) stands directly before one of ad's verbs, wherever it sits (a case pattern, a redirect prefix, `find -exec`, `flock`, `unshare`, an alias whose value is built); `[`, `[[` and `test` are left alone. Past 64 KB a command word built at run time is also found after `!`, `if`, `then`, `do`, `while`, `elif`, `until` and after a wrapper chain of any length (`env -i ${A}d …`); and the short-command check, whose parser stops reading a wrapper chain at about 12 words, asks for a longer chain that ends in a built name and one of ad's verbs.
- Internal (packs foundation, P0.3 early part): the wrap-up proposal kinds are one registry (`src/wrapup/kinds.mjs`). Each kind is a row with its data and the functions the other modules asked by name before (validate, resolve, apply, undo, render, screen, schema line); `schema.mjs`, `submit.mjs`, `apply.mjs`, `review.mjs`, `screen.mjs` and `targets.mjs` look the kind up instead of switching on it, and the model-facing schema text is assembled from the rows. A pack can add a kind, or checks on existing kinds (`augment` rows: they get frozen copies, can only refuse, and a post-apply step can only add text and never fail an apply), from its own `src/packs/<pack>/index.mjs` (four empty stubs added). A golden snapshot generated from the pre-registry tree pins validation, the content screen, review lines and target resolution for every kind (`test/wrapup-kind-differential.test.mjs`); the apply and undo dispatch is covered by the existing seam tests, which an agent shell skips and an owner run covers. Two deliberate differences: a kind named like an `Object.prototype` member (`toString`) is plainly "unknown kind", and `review --kind constructor` finds no kind. New `src/packs/git-facts.mjs`: `numstat`, `nameStatus` (with `-M`), `commonDir`, `isAncestor`, `dirtyHash` (verify's tree hash; it writes objects into the repository, so not for hooks) and `quickHash` (read-only, for hooks), all through `verify/git-safe.mjs` with a deadline or remaining-time argument; nothing a repository's config names (filters, textconv) runs. Nothing user-visible.
- Fixed: the signing key `wrapup.key` is made by one shared creator (a temp file linked into place, then read back) for both the wrap-up signer and the seal of the user's switches, so a concurrent reader never sees an empty key. The hook path is lighter after the self-protect fixes: a command up to 64 KB keeps the full parse (repeated words are judged once), one past 64 KB is judged by a linear scan (plus the full parse of its first 64 KB, always, since the scan can't read through a wrapper like `command ${A}d …`) (a path denies, a name, a command word built at run time, a write or an exec asks; no scan takes more than ~140 ms on a 1 MB adversarial line, and a 400 ms budget asks when over) after the full parse of its first 64 KB, and the fast path says "check" without its regexes past 4 KB (an `agent-` run of 64 KB took 4 s in them), `node:crypto` loads on first use, and the parent-chain probe and the dialog code are never loaded by `tool.before`.
- Security: the dialog of every loosening (`protect off`, `verify config` loosening, registering an `AD_ROOT`) now says "If you didn't just ask for this yourself, don't type the code: an agent may be trying to turn off a safety check.". `sealRecord` reads the signing key and throws when there is none; only setup and the user-only commands make the key, and `protect on` or a tightening write makes none.
- Upgrade note (pack settings, unreleased since 3.4.0, no shim): a pack settings file written before the high-water mark (`hwm`) existed reads as unsigned, so its loosening values read as the defaults until `packs config` writes it again.
- Internal (pack foundations, follow-up to the untrusted wrapper and the pack settings): the instruction patterns in `packs/untrusted.mjs` no longer withhold normal facts (`Tests run: 42`, `Run: npm test passed`, `must-fix list: 3 items`, `From now on-call is Priya`); they need the shape of an instruction, apply to free-text fields only (`facts` names the fields the plugin collected itself), and a withheld line shows as `[N line(s) withheld]`. The pack settings carry a sealed high-water mark (`hwm`) so the epoch never falls back to a number an old sealed copy carries.
- Internal (pack foundations, nothing changes for users): `security/agent-seal.mjs`, a signer for what the agent's own processes write, with its own key (`memory/pack-agent.key`), MAC domain and frozen purposes, none of them a user-seal purpose; `packs/store.mjs`, a record writer of its own (links and hard links refused, 0600, temp file and rename, a MAC bound to the record's place); `packs/settings.mjs` and `settings-write.mjs`, the sealed pack switches in the guarded `memory/pack-settings.json` with a sealed epoch in `hooks/` (a loosening needs the user; the environment only tightens; an old sealed copy fails); `packs/untrusted.mjs`, one wrapper with a fixed header and a pinned origin for recorded text; `packs/stores.mjs`, the list of every pack store for export, purge, forget and the uninstall report, plus `storeIntegrity` ("integrity failed, key changed"); `security/read-or-create.mjs`, the shared key creator (the same file as in the dialog-text fix). self-protect now denies an agent's shell `pack-agent.key` and the signer's module name like `wrapup.key` (`SEAL_KEYS`). Known limit, now in `docs/security.md`: the Read tool is not in the PreToolUse matcher.
- Security (memory, follow-up to the memory/wrap-up fixes): a 40-hex value under a generic name (SESSION, COOKIE, SECRET, TOKEN, AUTH, KEY) is redacted again; only a name that reads like a commit or ref (sha, commit, rev, ref, head, base, from, to, hash) exempts it. The cwd-less memory-file check walks every parent folder for links, not two. Render time withholds a non-user note that starts a clause with a command to the assistant ("Claude, run ..."). `dropWhereClosed` skips `__proto__`, `constructor` and `prototype`.
- Security (flows): a run agent can no longer redirect the workspace's git. The guard denies its writes to any path with a `.git` component (any case, and the Windows spellings) and to `.gitattributes`; the main thread pins git on a workspace to the git folder `flows state pointer` recorded (`--git-dir`/`--work-tree`, no attributes file), refuses when `W/.git` no longer says so, hashes with `--no-filters` and diffs with `--no-textconv`, blanks every configured filter and diff driver, enforces `--no-ext-diff --no-textconv` itself and has no `status` in a workspace; a CRLF-only difference counts only where `core.autocrlf` or `eol=crlf` says so. Before, a rewritten `W/.git` plus a clean filter ran a command on the main thread at verify or Apply. Known limit: a workspace that matches only through a clean filter (git-lfs) now reports a mismatch.
- Security (flows): Apply and undo never write, delete or restore a path with a `.git` component, a submodule entry (160000, or a file that became one; before, that deleted the user's file) or a link whose target is absolute or leaves the tree. A link must also land inside the tree physically (a chain like `a -> .`, `b -> a/..` is refused). A run that changes a file on a short closed list (`.gitmodules`, `.githooks`, `.husky`, lefthook and pre-commit configs, `.envrc`, `.config/git/hooks`) writes nothing until the user's own recorded yes to exactly that list (`flows state answer --confirm-path`); a command-line flag no longer counts. In-place runs refuse `.git` at any depth, and `flows inplace undo` before `end` leaves files that differ (it can't tell the run's bytes from your later edits).
- Security (flows): allow rules for the plugin's own files name its absolute path instead of `*/server/flows.mjs` and `*/scripts/flows-pointer-check`; saved checks become rules only as plain words; `second-opinion` reads only real files in the run's real meta folder; the guard denies the main thread's flows lines with a `..` step, an extra flag, an embedded quote, `$` or backtick in the second-opinion and pointer-check lines, and, while a run is live, `git -C` folders with `..` and `git apply --unsafe-paths`.
- Security (second host): when the separate workspace can't be made, flows asks again, naming the files, before editing in place; the yes to the run no longer carries over.
- Security (release): the release build job installs with `npm ci --ignore-scripts` (no dependency install script runs in the release build; the package uses `node:sqlite` and `better-sqlite3` is optional). Every GitHub Action in `.github/workflows` is pinned to a full commit SHA with its version in a comment, and a test enforces it.
- Security (marketplace): `build-host-packages --git-sources` now writes `sha` next to `ref`, resolved from each plugin's `{name}--v{version}` tag (an annotated tag is peeled to its commit) or given with `--git-sources-sha`, and refuses a missing tag. The marketplace on main pins the 3.4.0 tags to commit 40b99d7.
- Security (installer): the guard copy is verified file by file (`guardIntact` hashes every file the manifest lists, not the manifest alone) and a mismatch refuses to load it; backups and the ad-root folders the installer creates are owner-only (0o700 folders, 0o600 files); the installer and `flows allow` refuse to edit JSON settings that hold a duplicate key; the hook root check refuses a backslash on POSIX. The check caches hashes by mtime, ctime, size and inode (about 15 ms warm). A process running as the same user can still rewrite the guard copy: that depends on the host's sandbox.
- Security (flows): `flows context` no longer prints branch or skill names (`branch: none|ok|hidden`, a short hash for bound skills, a count for repo skills).
- Tests (Windows): the full matrix on main failed two tests on Windows. `child-env-guard` imported `ad-root.mjs` by a bare `D:\...` path (Node reads `d:` as a URL scheme: it needs a `file://` URL), and the `verify-vx-mcp` unbound-server test ran its child in a temp folder beside the temp home, so the walk up for a project marker went on into the real profile (on Windows the temp folder is under it) and bound a project. The child's folder now sits inside the temp home, where the walk stops. No product change: `trustedHome()` already treats a planted `USERPROFILE` like a planted `HOME` (`os.homedir()` reads it on Windows; the account's own profile comes from the passwd entry).
- Tests: no test can reach the developer's real home. A child run outside the node test runner now gets a temp
  `HOME`/`USERPROFILE`/`XDG_*`/`CLAUDE_CONFIG_DIR`/the other host's config home through `outsideRunnerEnv` (testkit/child-env.mjs),
  used at every site that dropped `NODE_TEST_CONTEXT` with the real `HOME` (evals-suite, security-self-protect,
  verify-lessons-recall, verify-trust, verify-fixtures, verify-real-toolchains) and the children that ran with the
  home as their working folder (verify-vx-mcp, host-packages, install-no-answer, l7-s4-sweep, marketplace,
  memory-package). `npm test` and `npm run ci:local` run through `scripts/real-home-sandbox.mjs`: on Linux with
  bwrap the real `~/.agent-daemon`, `~/.claude`, `~/.claude.json`, the other host's `~/.` folder, `~/.gemini`, `~/.cursor` and
  `~/.config/Code/User` are replaced by temp folders for the run (the product reads the passwd home on purpose,
  so a temp `HOME` alone does not shield them; four files that need root-owned binaries run outside the mount
  sandbox); without bwrap a full run is refused unless `--allow-real-home` (quick, file-scoped and CI runs warn
  and go on). `test/child-env-guard.test.mjs` fails a test or testkit file that drops `NODE_TEST_CONTEXT`
  without a temp home.
- CI: pull requests and pushes to `main` run one quick job (brand, claims, flows checks, build; about a
  minute) instead of the 3-OS, 2-node test matrix, and a new push cancels the old PR run. The full matrix
  (windows, macOS, node 22 and 24, flows shards, flows run, install e2e) runs nightly at 21:30 UTC and on
  `workflow_dispatch` (with an OS choice); a failed nightly opens or updates one `nightly-ci` issue. The
  release workflow's CI dispatch still runs the whole matrix. New `npm run ci:local` (`--quick`,
  `--file <text>`) runs the same checks and the full test suite in parallel in your own terminal; inside
  an agent's shell it skips the seam tests that refuse there and says so. See docs/contributing.md.
- Security: self-protection's findings from the 9 Dec audit (docs/security.md, docs/rules.md).
  The switches the user alone may flip are tamper-evident: `protect off` and `verify config` seal their
  records with an HMAC made with this install's own secret (the wrap-up key, one purpose each), and a
  forged, copied or older unsigned `self-protect-off.json` or `verify/settings.json` is no switch (on, with
  a note in `doctor` and `protect status`); an environment variable can now only tighten a verify setting
  (`AD_VERIFY_GUARD=on`, `AD_VERIFY_STOPCHECK=block|warn`; `AD_VERIFY_MODE=nonstop` grants nothing).
  The check also stops: a `cd` glob into `verify`, `flows`, `engine` or `projects`; a relative write after
  `cd -`, `popd` or `pushd` (judged by name alone); inline code (`node -e`, `python -c`, `perl -e`,
  `ruby -e`, `bash -c`) that writes to a path it builds at run time (asked, stopped when aimed at ad's
  state); a command over 64 KB that names a protected thing or writes; `verify config guard=off|stopcheck=warn|off`
  as a protected verb; reading or writing the signing key from the shell; NotebookEdit's `notebook_path`.
  `protect off`, `verify config` loosening and registering an `AD_ROOT` share one user-only gate: no agent-shell
  marker, a real terminal, no agent in the parent chain (`/proc`, `ps`; an unreadable chain refuses), and then the
  dialog code whatever the ancestry says, since an agent can open a terminal of its own (`env -i`, a pty or a
  `setsid -f` terminal no longer pass). `protect on` raises a sealed epoch, kept as two records (memory/ and hooks/) that
  must agree and never default to 0, so an old `protect off` record can't be replayed. A bare `cd` goes home;
  recursive readers of the root, `$(<wrapup.key)` and `read x < key` are stopped. Read, Grep and Glob are not routed
  to the check (the plugin matcher stays Write|Edit|MultiEdit|NotebookEdit|Bash|PowerShell: a node start on every read
  costs ~65 ms and a same-user script reads the key anyway). docs/security.md states what the seal and the rules do
  and don't cover. A command over 64 KB that hides a write or exec asks (a protected name still denies).
  `AD_ROOT` is used only when it is the default root or one the user registered (setup, in their own
  terminal; sealed), else ignored with a stderr line; the home folder is the account's own (passwd); the stamp
  that rate-limits the message is written inside the default root, never through a link. The plugin's PreToolUse entry now
  names Bash and PowerShell and runs self-protection for a plugin-only install (it passes through when setup's
  entry runs it).
- Fixed (security, memory and session-end learning): approving a learning, a memory-file proposal, a forget or a reword could write through a repository's symlink (`.claude/memory/MEMORY.md` pointing at `~/.claude/CLAUDE.md`, or a linked `.claude/memory` folder). Every memory-file write now goes through one checked writer (`src/memory/memory-file.mjs`): no link or hard link on the way, a real place inside the project, its data folder or its own `~/.claude/projects/<encoded path>` folder (no longer all of `projects/`), `O_NOFOLLOW` on the open; a link candidate is skipped; the review shows the destination; a learning's undo takes its file write back.
- Fixed (security): the skill-powers screen was bypassed by YAML forms (quoted keys, merge keys, anchors and aliases). A strict front-matter reader now refuses those forms, names `allowed-tools`, `hooks`, `context`, `agent` and `shell` by their parsed keys and flags any key outside `name`, `description` and a short display list. The hidden-character screen covers every Unicode format character and the blank-rendering letters (U+061C, U+3164, U+2800, U+034F, U+206A-206F, U+FFF9-FFFB, ...).
- Fixed (security): an unbounded search query could freeze the memory server. The query keeps 500 characters and 32 distinct words; the server holds each tool's declared type, enum, length, range and item limits in one place (schemas without limits gained them), refuses a call over 64 KiB or a line over 1 MiB, and `memory_feedback` takes 20 verdicts per note and project. The 30-proposal cap counts only unflagged proposals; flagged ones are capped at 20 apart.
- Fixed (security): secret redaction missed a secret split by an invisible character (soft hyphen, U+3164, U+2800, ...), `mysql -p<x>`, `sshpass -p`, `-u user:pass`, `--password '<x>'`, several provider shapes (Twilio, Discord, Telegram, Shopify, Vercel, Supabase, Doppler, Sentry) and long hex or base64 `NAME=value` values; and `example` or `xxx` anywhere in a value exempted it. Placeholders now count only as the whole value.
- Fixed (security): the recall-time injection screen was weaker than the wrap-up submit screen. Notes whose origin is not the user (agent, wrap-up, import, unknown) now face the full screen when they are shown: flagged ones are withheld, and URLs and shell snippets in served ones are defanged.
- Fixed (security): wrap-up record signatures (version 2) bind the project, an ad-root id and the status, and must be lowercase hex. A record from before is shown as `RE-REVIEW`, skipped by batch accept and never applied as it is.
- Fixed (security, review round): the strict front-matter reader now handles an indented root mapping, a `...` line and block scalars; the user-wide memory file is exactly `<ad root>/user.md`; a memory write re-checks its folder after the open and before the rename; placeholders no longer let `PASSWORD=Hunter2EXAMPLE` or `PASSWORD=<S3cr3tPass>` through, and the entropy rule skips paths, git SHAs, `-u user:group` and `--pass true`; a note with no origin is treated as untrusted at recall and descriptive notes ("Never push directly to main; open a PR") are served, with the reason shown in `ad review` when one is withheld; the profile is screened line by line; the signing key and ad-root id are created whole or not at all; the memory server keeps its old leniency (`null` as absent, `limit` as a numeric string), counts bytes, and drops an over-long stdin line while it arrives.
- Fixed: a work mode a tool added to yours is named as the agent's ("set by you; the agent added guided"), not "(set by you)". Tightening only, as before.
- Security: verify runs the repo's own commands only after you trust how the repo runs, in your own terminal (`verify trust-repo`; first run per repo, and again when its package.json, scripts, tool or run configuration change; test and source files are not part of it; the record is sealed). From the MCP tools an untrusted repo returns `refused`. The commands run without `AD_*` variables and the agent hosts' own variables. docs/verification.md says plainly that a pass is only as trustworthy as the repo.
- Security: the Stop check fires on any unverified code change (not only on a done-claim in the last two sentences), and a session with Bash, MCP, subagent or unknown tool calls, or an unreadable transcript, is checked by the tree; the trust guard asks on every distinct weakening and on a retry of a denied edit, not once per file.
- Security: verify's git calls ignore `.gitattributes` filters, textconv drivers, hooks and the attributes file; the tree fingerprint covers what a symlink points at; verify status says stale when the tree differs from the one the run started on, and only that tree counts as verified; secret redaction covers more names (`*_PASS`, `*_PWD`, `*_COOKIE`, `*_CREDENTIAL`, `*_PRIVATE_KEY`, `*_DATABASE_URL`), `/` and `+` in values, `-p<secret>`, `-u user:password` and `--*pass*` flags.
- Fixed: the release job's plugin-tree commit to main was never tested, because pushes made with `GITHUB_TOKEN` start no `push` or `pull_request` workflow (main sat red after 3.4.0). The job now dispatches `test.yml` and `validate-plugin.yml` on main after the commit or the fallback PR (`actions: write` on that job only; both workflows accept `workflow_dispatch`). `docs/releasing.md` gains the npm trusted-publisher binding, the npm propagation delay and the `dist/src/` tarball layout.
- Fixed: `doctor` printed lines that seemed to contradict each other ("nothing in use yet: 70 learnings wait" next to "936 learnings in use, 165 waiting"). The recall row counts this project only, the learnings row counted every project, and neither said so. Both now name their scope ("in this project", "in all projects").
- Internal (no behaviour change): the hook dispatcher is step-driven. `src/hooks/step-table.mjs` holds one table of steps per event (tool.before, tool.after, subagent.stop, stop, pre.compact, session.mark), with the old bodies moved unchanged into `src/hooks/core/*.mjs` as `core` rows; prompt.submit gets an empty, ordered typed-handler phase before its single core row (a claiming handler sets `ctx.suppress`, treated exactly as a typed `/mode`: not captured, not extracted), and session.start gets an empty tail-hook list inside `runSessionStart`. `OWN_ONLY_STEPS` is derived from the tables; `ROUTES`, `EVENTS` and `adEventOf` stay literal and are held to what they were by a test. Stop steps share one deadline of 4.2 s counted from the process start (`minLeftMs` per step, an `after` kind that runs behind a block, one tree fingerprint per Stop). Proven by golden tests (stdout plus the state folder over a 57-case corpus in 32 install states, the generated `hooks.json`, `adopt` output on fixture settings) written before the change, and `scripts/hook-latency-compare.mjs` (tool.before p50 against a base checkout). docs/hosts.md lists the hook events and their time limits.

## 3.4.0 (beta)

The release after 3.3.0: memory now ships with the `flow` plugin, work modes, the verification
pack and the session-end learning loop. It goes to npm `beta` and the marketplace first, then to
`latest` after the soak in [docs/releasing.md](docs/releasing.md). The highlights come first; the
details of each item follow under Details.

### Highlights

- New: **flows**, the `flow` plugin for Claude Code. Typed presets `/flow:build`, `/flow:fix`,
  `/flow:critique`, `/flow:iterate`, `/flow:parallel` and `/flow:project`: each works in its own
  workspace, reviews the result and applies it to your tree only when you say so. `flow` depends on
  `agent-daemon-memory` (`>=3.4.0-0 <4`); both plugins carry the release's version. The memory
  installer offers it, and `flows` is a new CLI verb.
- New: two optional **flow packs** of typed recipes, `flow-playbooks` (adopt a repo, bake-off, incident,
  research, wrap-up, commit-and-ship, spike and more) and `flow-habits` (spend guard, long-run continuity,
  progress check, plain-language debrief, backlog grooming, stakeholder message and more). None is
  model-invocable. `npm run check:flows-personal` keeps personal content out of the flows sources.
- New: **work modes drive the presets.** Every preset has a default mode and runs in the stricter of that
  and the mode you set; a mode the agent sets through `memory_mode` can only tighten, and a mode noticed
  in your prompt is shown as a suggestion. The first line of each run says which mode applies.
- New: the **verification pack**. The `verify-change` router skill picks the checks that fit a diff and
  runs the project's own tests before the agent says "done" (a Stop check asks for that evidence when a
  reply claims "done" over unverified code changes); typed `verify-run`, `verify-report`,
  `verify-plan` and `verify-trust` commands; a read-only `verifier` agent; runners for JavaScript, Python,
  Go, Rust and Java/Kotlin; a trust guard against skipped, weakened or deleted tests; and the MCP tools
  `verify_run`, `verify_trust`, `verify_plan` and `verify_status`, so a flow's tester and validator use the
  same engine. The pack adds one model-invocable skill to the list, not six.
- New: the **session-end learning loop** ([docs/session-end.md](docs/session-end.md)). `/agent-daemon-memory:wrap-up`
  (or an end phrase) turns a session that changed something into proposals that wait for your own review
  command; nothing is applied for you.
- New: a **protect switch**. `protect off|on|status` turns self-protection off and on; `off` runs only in
  your own terminal.
- Change: the first-time README, the Start here list and the 3.4.0 release checklist; 12 eval cases for
  `claude plugin eval` under `evals/`; `scripts/validate-built-trees.mjs` and a workflow that run
  `claude plugin validate --strict` on the built trees when the CLI is present.
- API v2 (additive; `API_VERSION` stays 2): `dispatchHook`, `store.sessions`, `ingest.run`, portability
  export/import, read-only list readers and `runCli` options for hosts that embed memory.
- Fix: security hardening. The review gates read the real terminal and environment, never an API argument;
  no test seams or raw store handle ship in the package; and self-protection no longer stops read-only
  scripts, edit scripts or a plain `export PATH=...` while still stopping writes to its own files.
- Fix: install and setup. Omarchy, mise and per-account config folders; a closed stdin no longer crashes
  `install`; hooks capture after install then setup; no futile safety offer; the preview worker ships and
  every open refuses a newer store.
- Fix: a correction typed at the prompt counts as a correction in the metrics, and `doctor`'s smoke test
  stops waiting on a server that exited.

### Details

- New: a Stop check for verification. The model does not always choose to read a skill, so the
  `verify-change` router never fired before "done" in the first eval runs. A new Stop step now blocks once
  when the last reply claims completion (English, plus Hinglish such as "ho gaya"), code files changed
  since the last verify run, and the session is not `read-only` or `plan-only`: the model is asked to run the
  `verify-change` skill (or `verify_run`) and report the result. It fires once per tree, never inside a Stop
  block, and wins a same-turn wrap-up block. `verify config stopcheck=block|warn|off` (or
  `AD_VERIFY_STOPCHECK`; loosening it is yours, like the guard) turns it down. A reply that claims nothing
  reads no file and runs no git. Only the last two sentences count, a hedge (but, still, fails, next, plan,
  should, might, once, if) is no claim, css/html and generated output are not code, and the step has one
  ~2.5 s deadline. Self-protection now covers the whole `<ad root>/verify/` folder (settings, last-run, run
  state, evidence, summaries, Stop-check state) against an agent's Write, Edit and shell, so a forged
  `last-run.json` cannot silence the check or fake `verify_status`; reading stays free.
  [docs/verification.md](docs/verification.md) describes the Stop check, and the `verify-change`
  description now leads with "before saying done".
- Flows: every preset's context block takes the flags the skills pass (`--session`, `--preset` and
  `--override` for `mode:<name>`, next to `--host`, `--project` and `--section`), with the CLI's own checks,
  so the work-mode row, the preset's mode and the one-word override reach the model. A test renders every
  host's skills, runs each `context` and `second-opinion` command it finds against the real server, and
  fails on a flag or verb it does not know.
- Flows: at chat depth, `/flow:build`, `fix`, `iterate` and `parallel` edit nothing until you pick, in one
  question, **Run in a workspace** (recommended: light depth, then Apply) or **Edit my tree directly**
  (said plainly: now, no workspace, no Apply, no undo point beyond `git diff`). With nobody to answer (a
  headless `-p` run) the run stops. A static test on every host's rendered text rejects any in-place
  instruction that is not tied to your own pick.
- Fix: the eval suites after their first run (`evals/`). Two graders now check what the model did, not
  whether the plugin was loaded; the two `/wrap-up` cases send the command as the whole prompt (a command
  inside a sentence is plain text); the `critique` case accepts a stop at the preset's approval step; and
  the README lists the flags a run needs and why the `flows` cases are run by hand.
- New: more kinds of session-end proposal ([docs/session-end.md](docs/session-end.md)).
  Eight more kinds, each with a review word, an apply path, an undo and the same
  signature, real-path, exclude and base-hash checks as the first kinds:
  - `skill-retire` (tier C): the skill's folder moves to an archive under the ad root, never
    deleted; a tree hash of the whole folder is the base; undo checks the archived copy.
  - `rule-suggest` (tier C, never batch): one rule line in `CLAUDE.md` and/or `AGENTS.md`, outside
    ad's managed blocks (never in or across one, a block never closed refuses, every block must be
    byte for byte what it was). Other kinds still refuse those files.
  - `memory-file`, `recurring-mistake` (links to the mistakes report; the count is the store's),
    `memory-stale` (tier A; `memory-file` is tier C: it steers agents), `backlog-item` (tier A, opt-in: `config wrapup backlog <path>`, needs your
    own terminal), `eval-case` (tier B: data under an existing `evals/`), `setup-hint` (text only,
    never applied, never batch-picked).
  - Hardening after review: control and invisible characters are flagged in every kind (a rule refuses them) and shown as marks;
    typed-turn evidence must be every quote; full rule text in the typed yes; the note a stale/recurring row names is shown;
    only UTF-8 that writes back unchanged is edited; an undo of a rule or backlog line takes out only its own line; no append inside
    an open code fence or comment; `both` skips a link to the other instruction file.
  - `guard-rule` and `skill-merge` stay refused (not trivially safe / two files, one undo).
  - `review --kind rules|retire|memory|stale|mistakes|backlog|evals|hints`. A rule and a backlog
    line carry no base hash and no stored diff (other proposals add to the same file): the review
    shows what would be added to the file as it is now.
  - The brief gains a short section naming this project's notes by id and which places exist
    (instruction files, the backlog, `evals/`), so the model is not asked to guess.
- New: `setup --allow-wrapup` (opt-in) adds the two wrap-up tools to `permissions.allow` in your
  Claude Code settings so the automatic path doesn't ask once per session; ledgered per rule,
  removed by `uninstall` (only those two names, byte for byte). `setup` offers it in one line.
- Codex keeps the typed `$agent-daemon-memory-wrap-up` only: no Stop, SessionEnd or PreCompact is
  written for Codex (see docs/session-end.md).

- Feature: work modes drive the flows presets. Every preset (the six `/flow:*` ones and the
  pack recipes) declares a default work mode, reads the session's mode and runs in the
  stricter of the two. It acts only on a mode the user set with their own command; a mode set
  through the `memory_mode` tool (stamped `tool`, no longer `user`) counts only when it
  tightens, and a mode noticed in a prompt is shown as a suggestion and not applied. A preset
  reads its own session's mode when the host gives the session id (`flows context --session`),
  and the tool refuses a write from a session that isn't the folder's current one.
  The first line of each run states the active mode and where it came from, and a one-word
  override (`mode:<name>` first in the arguments, applied by `flows context --override`)
  applies to that run only, is never saved, and takes only a gate or a pace: `commit-each`,
  `ship` and `nonstop` are refused. `plan-only` + `loop` and `part-by-part` + `commit-each` now have their own
  meanings. `flows context` takes `--preset <name>` and adds the session's mode as rows of
  the facts block; the workflows take the final modes as a `mode` argument. The
  `memory_mode` answer now says whether the mode was set by you or noticed in your prompt.
  `scripts/flows-modes-mutation.mjs` checks the user-set-only and stricter-wins guards.
- Change: the built-in work-mode phrase table is plain English only. Your own phrasings go
  in `~/.agent-daemon/work-mode-phrases.json` (mode names as keys, a list of phrases each).
- Change: flows' own word for where a run's edits go is "workspace" everywhere: `flows state
  init` takes `--workspace workspace|critique|main-thread` (was `--mode`, now refused with a
  message), and the run pointer's and record's key is `workspace`; older pointers and run
  records written with `mode` still read.
- Flows sources: two new optional packs of typed recipes, `flow-playbooks` (adopt a repo, bake-off,
  bearings, incident, research, wrap-up, commit-and-ship, nudge loop, recon, spike) and `flow-habits`
  (spend guard, long-run continuity, progress check, plain-language debrief, backlog grooming,
  competitor teardown, stakeholder message). None is model-invocable. They merge onto the flows port
  and need no wiring (`docs/flows-library.md`).
- New: `npm run check:flows-personal` scans the flows sources for personal content (paths, personal
  fields, third-person wording, reserved command names) and reads private terms from an untracked
  file named by `AD_PRIVATE_DENYLIST`.
- Fix (work modes): the `memory_mode` tool, an agent's call, no longer stamps its changes as the
  user's. It writes `source: "tool"` and may only tighten (`plan-only`, `read-only`, `guided`,
  `part-by-part`, `step-through`): it never relaxes, replaces or clears a mode you set with the mode
  command or that the prompt hook noticed in your words, and `nonstop`, `loop`, `parallel`,
  `commit-each` and `ship` stay yours. A mode record with a mode name this version doesn't know is
  corrupt everywhere (the verify engine already failed safe; the read-only check now asks before
  writes too). The check before tool calls also covers `NotebookEdit`, as read-only and the trust
  guard already did.
- Changed (skill listing budget): the verification router skill is renamed
  `verify-change` (it was `verify`; the typed commands `verify-run`, `verify-report`,
  `verify-plan`, `verify-trust` keep their names). It is now the pack's only model-invocable skill:
  the five technique skills (`verify-tests`, `verify-quality`, `verify-security`, `verify-ui`,
  `verify-ship`) carry `disable-model-invocation: true` (and `allow_implicit_invocation: false`
  in the setup route's `agents/openai.yaml`) and the router reads them. The plugin's model-invocable skill
  listing drops from about 4,700 to about 1,150 characters, held under 5,000 by
  `test/skill-listing-budget.test.mjs`; the plugin ships 11 typed commands, held at 15 or fewer.
- New: the session-end learning loop ([docs/session-end.md](docs/session-end.md)). At the end of a
  session that changed something or drew a correction, one pass in your own session turns what
  happened into proposals (skills, doc edits, new docs, notes, a handoff, test gaps) that wait in
  the review queue. The plugin makes no model call: a code-only gate (trivial = no edits and no
  corrections; subagent, headless and flow-run sessions skipped) and collector build a capped,
  scrubbed brief, and a code-only submit step validates, dedups (70% overlap becomes an update),
  screens for injection, scrubs secrets and personal content, and stores pending proposals.
  - Triggers: the typed `/agent-daemon-memory:wrap-up` command, an end phrase in the prompt hook,
    one Stop block per session after it, a SessionEnd marker, a PreCompact snapshot, and an offer at
    the next start. Stop is a shared list (`src/hooks/stop-steps.mjs`): a block from an earlier step
    (verification) wins the turn.
  - Apply paths (new, token-only): skill new/update, doc update/new, note, handoff, test gap, each
    with a base-hash check, an undo (`review undo <id>`) and symlink/`..` escapes refused. Only the
    review command reaches them; a guard test checks the import graph and mutation-checks the gate.
  - `review` shows one queue; `review --wrapup [--kind docs]`; tier C (skills) is never batch-accepted,
    docs join the first batch key; proposals expire after 14 days and go outdated when their target
    changes. A SessionStart line says "N proposals ready".
  - `config wrapup off|offer|auto` (default auto, widening needs your own terminal), per-kind and
    per-path opt-outs, `AD_WRAPUP=off`, `wrapup status|skip|brief|submit`. New tools `wrapup_brief`
    and `wrapup_submit` (they write pending data only). New routes: `stop`, `session.mark`
    (SessionEnd), `pre.compact`; `setup --no-plugin` writes them too.
- New: `protect off|on|status`, a switch you can use to turn self-protection off and on
  (`rules pause` never touched it). `protect off [--for 30m|1h|1d | --until-resume]` runs only
  in your own terminal with the proof `rules pause` takes (the review checks and a typed
  code); it is refused from the agent's shell, from a script with no terminal and from piped
  input. `protect on` and `protect status` always run. While it is off the check makes no
  decision, the hook log says `self-protect: off`, `doctor` shows "self-protection off since …
  (until …)" and the session start says so. The state is one file in ad's guarded
  `memory/` folder; a missing, malformed, linked or expired file means on. Rules and the starter
  safety policy are not affected (docs/rules.md says how to pause all three). An agent can't
  turn it off: not with the verb (bare, wrapped, nested), not by writing the file.
- Fix: self-protection judges a `cd` or write target with a glob or braces that can name ad's
  state (`cd ~/.agent-d*/memory`, `echo x > ~/.agent-d*/memory/a`, `~/.agent-{daemon,x}/…`), a
  `cd` through `CDPATH`, and the file name of the self-protection switch in any folder. A
  program not known to only read that names ad's state in inline code, a bind mount or a remote
  path, or runs inside it with no file argument, asks. A redirect on an ad command is a write
  (`ad report > <state file>`). A link, mount or `mv -T` that replaces ad's root or a folder above
  it is denied. A verb with a glob in it (`ad prot*ect off`) is stopped. Path-like strings in MCP
  tool input are judged as a file tool's when a host routes the call to the check; ad's own entry
  matches the shell and Write/Edit tools only, which `doctor` now says.

- New (verify x flows): a flows run's tests carry the verify engine's evidence. The `tester` lists the
  memory server's `verify_run` and `verify_trust` and the read-only `validator` lists `verify_status` only (both
  MCP prefixes), and nothing else of the memory package: the rule that run roles never run the package's
  commands or `ad` stays, with these tools as its only exception. A run's test step calls `verify_run` in the
  run's workspace on the agent budget and `verify_trust` against the run's base snapshot. What the tester
  types is a claim: a small read-only step after it reads the engine's own record of the workspace, and the run's
  `verification` is that record, for the run's workspace, agreeing with the tester's `VERIFY-RUN`,
  `VERIFY-FOLDER` and `VERIFY-SESSION` lines and for the tree the tester just snapshotted. A claim with no
  record, or a pass from an earlier round, is never a pass. Verify runs now store a tree fingerprint in
  `last-run.json` and the run state, and `verify_trust` keeps its flag count in `last-trust.json`;
  `verify_status` takes `run` and `expect` and prints the record as `key: value` lines. A call that names its
  run (`run`) works in that run's workspace only (no cwd and the project's folder are refused); a tool cannot
  tell its caller, so a call that leaves `run` out keeps the ordinary folder rule and lands in its own
  folder's record, which a run never reads. Only the verdict `pass` is a pass, and a clean one has a trust
  record with no flags (`counts-unknown`, `incomplete`, `not-run`, `nothing`, `no-tests`, `refused`, an odd
  word, a claim with no record, a stale pass and a pass with trust flags are not). With the memory server up,
  a result that is not a clean pass is not done: `fix` returns `proved: false`, `iterate` cannot stop, and
  `build` and `parallel` get a fix round or report `notVerified`; the read-only step costs one agent per
  verifying tester, so the caps are one wider (`build` 14, `iterate` 6 per round and 31, `fix` 9). `mutate`
  and `base` are limited only by the engine's own time box. Without the memory server flows says
  verification was not run. `read-only` and `plan-only` runs skip `verify_run` (the engine answers
  `not-run`). `prove` is a typed alias of `verify-change` with no router of its own, and `next` lists it.
  See [verification](docs/verification.md#flows-runs-and-verification).
- Feature: `install` offers the flow plugin. One line in a terminal, default no; `--flows` opts in
  in a script and `--no-flows` skips the offer. On Claude Code it runs `claude plugin marketplace add` and
  `claude plugin install flow@agent-daemon` (or prints the `/plugin` lines with no `claude` or with
  `AD_SKIP_CLAUDE_CLI=1`) and reads the result from `claude plugin list --json` `errors[]`, never an exit
  code. On the second host it writes the flows skill folders and TOML agents through flows' own setup (marker and
  sha, ours only). `doctor` gains `flows.installed`, `flows.version`, `flows.dependency`, `flows.workflows`
  (conditional on `CLAUDE_CODE_DISABLE_WORKFLOWS`), a row for the second host's files and a "Start here" list of at most 8
  commands. `uninstall` removes only flow's own entries, skill folders and agent files (a changed or
  foreign one is kept and reported); `--purge-data` also deletes flows' run data after a typed
  confirmation. The marketplace build gains `--git-sources <url>`: entries as git sources at
  `{name}--v{version}` tags (not used by the release yet).
- Feature: flows, the typed presets for Claude Code (`/flow:build`, `iterate`, `critique`, `parallel`,
  `fix`, `project`), ships from this repository as a second plugin, `flow`, in the same marketplace and
  version as `agent-daemon-memory`. It depends on memory (`>=<line>.0-0 <next major`), and memory is
  unchanged when it is absent: the store version, the default hooks and the default MCP tool list do not
  move (`test/flows-isolation.test.mjs`). The `flows` verb of the memory CLI holds its settings, run
  counters and the second host's setup. The plugin keeps its scripts in `scripts/` and runs them by path, so its
  tree has no `bin/` folder. The release check now asserts that flows is complete.
- Change: `prove` is a typed alias with no setting, the `debug` slot is `diagnose`, and the six `*-run`
  workflows say they are started by their preset. A part step on a preset without a part cap no longer
  stops (and brakes) the run.
- New (verify from flows): three MCP tools put the verify engine in an agent's hands.
  `verify_run({cwd?, budget?, session?})` runs the checks on the 60-second agent budget and
  returns the verdict and counts; `verify_trust({cwd?, base?, mutate?})` is the trust gate
  against a ref or sha, with mutation only when asked and a tool is already installed (no
  downloads); `verify_status({cwd?, session?})` now takes a folder and a session and, with no
  `cwd`, also names the newest run in a linked worktree. `cwd` must be the server's project
  folder or a linked git worktree of the same repository (same `git --git-common-dir`, a
  work tree's top, listed by `git worktree list`); anything else is refused. Work modes
  apply: `read-only` and `plan-only` run nothing, a tool call can only tighten the mode and
  never runs more than the agent budget, and results are scrubbed. Run state now records
  `worktreeOf`, and the engine reads `CLAUDE_CODE_SESSION_ID` when there is no `--session`
  or `AD_SESSION_ID`.
- Changed (verify): tests that ran and exited 0 without counts the engine can read (a plain
  `node test.js`) report `Ran, exit 0, counts unknown. This is not a pass.` (verdict
  `counts-unknown`) instead of `Incomplete`. Counts are also read from plain TAP, `cargo
  test`, `go test -v` and `bun test`.
- Verification, languages: the engine now runs Go, Rust and Java/Kotlin end to end. Go gets
  `go test -json ./...` and `go vet ./...` (each Go module the diff touches), Rust gets
  `cargo test` (the touched crates of a workspace, `-p`) and `cargo clippy` where it is
  installed, Maven gets `mvn -q test` (touched modules, `-pl … -am`) and Gradle its wrapper
  or installed `gradle` (`cleanTest test`, touched subprojects). Pass, fail and skip counts
  come from each runner (go test events, cargo's result lines, the surefire and Gradle XML
  reports). A toolchain that isn't installed is reported as not set up, with the step for
  your OK, and the run is incomplete, never a pass; verify downloads no toolchain (a Gradle
  wrapper runs only when its distribution is already cached; `GOTOOLCHAIN=local`,
  `RUSTUP_AUTO_INSTALL=0` and Gradle's JDK auto-download off are set for the checks). On
  Windows Maven's `mvn.cmd` runs as `java` on its classworlds jar, with no shell. Go, Rust,
  Java and Kotlin are no longer listed as unsupported. See docs/verification.md.
- New: the `verify_plan` MCP tool (read-only, no parameters): what verify would run for the
  project's current diff, the commands and why, without running or writing anything.
- New: lessons from repeated failures. When the same check fails for the same reason in
  two verify runs (a service not running, a config or dependency missing), verify offers a
  note for your review. The reason is a code from a fixed list, never the output; the text is
  scrubbed and holds no output or path; it is saved pending and only active after you accept
  it in your own terminal, never accepted by verify (a row that comes back active, provisional
  or accepted is removed again). A secret-looking folder name is redacted in the evidence.
- Verification, install polish: setup copies the six pack skills (each with its references) into the host's own skills folder on the route that has no plugin skills folder, the model-invocable entry skills beside the typed commands, with a marker and a sha256 per folder. Setting up again replaces only our unchanged folders and names a folder you edited, or one that isn't ours, as kept; uninstall removes only folders that still carry our marker. The skills name the launcher's `verify` verb as the engine. `doctor` gets verify rows (engine, pack skills per host with count and version, guard entry, settings, recorder entry, state size), each with a fix hint. `uninstall` lists the verify state as data left on disk; `uninstall --purge-data` deletes it after the typed confirmation. State files carry a format number and a file of another format is ignored, never a crash (a plugin update can leave one). See [docs/verification.md](docs/verification.md).
- Verification router: the `verify` skill plans first (`verify.mjs plan`), routes each of
  the 41 techniques to its pack skill and reference, and holds the honesty rules (fresh
  evidence, no faked pass, your OK for shared environments and downloads). New commands
  `verify-plan` (the plan, runs nothing) and `verify-trust` (tamper flags and mutation on
  changed lines, time-boxed, no downloads), and the engine's `trust` verb. Verification
  follows the work mode: `read-only` and `plan-only` run no repository scripts, `auto` keeps
  the 60-second budget, `nonstop` runs the full plan; the summary names the mode. A
  read-only `verifier` agent ships with the plugin for parallel analysis on Claude Code.
- New (verification): the trust guard. While a verify run is active, an edit that
  adds a skip, only or xfail to a test, drops its assertions or weakens one asks you first,
  with a one-line reason; never a deny, once per file per session, recorded in the summary
  instead (with a notice) when you set `AD_VERIFY_MODE=nonstop`; a run's own mode can't
  loosen it. `verify-run` carries the session id, so the guard finds the run. The plugin gets a narrow PreToolUse entry for the edit tools; the
  entry setup installs also covers patches and shell writes and now matches MultiEdit. With
  no run active it is a no-op. Turning it off is your decision: `verify config guard=off`
  in your own terminal (refused from the agent's shell) or `AD_VERIFY_GUARD=off`.
- `verify run --mode` can only tighten the session's work mode and never grants `nonstop`: that comes
  only from your session mode or `AD_VERIFY_MODE=nonstop` in the hook environment (a passed
  `--mode nonstop` is ignored and the summary says so).
- New: the `verify_status` MCP tool (read-only) and `verify status`: the last run's verdict
  and the last recorded test run, for the agent to check before saying done.
- New, off by default: the test-run recorder (`verify.recorder=on`, installed by setup)
  records a test command's exit code and counts, never its output.
- Verification pack: the `verify-tests` skill tells the agent to prove a
  change before calling it done, and how: unit, functional, component, regression, smoke,
  coverage, mutation, property-based and fuzz, each with when to use it, a trust check
  (red before the fix, a hand mutation it catches) and the evidence to report. Every
  technique's example was run before it shipped.
- New commands `verify-run` (check the current diff, write a summary) and `verify-report`
  (show the last summary), on both command hosts. Install and, once per project, the
  session start name the command in one line.
- Docs: [verification](docs/verification.md) and [coverage](docs/COVERAGE.md), every
  technique of the testing chart with its stage, file, who runs it and status.
- New: the verify engine (`src/verify/`), the first half of the verification pack. It
  reads the project (JavaScript/TypeScript and Python, workspace monorepos scoped to the
  packages the diff touches), picks checks for the diff with a reason and a cost, runs
  them as parallel child processes without a shell (60 s for the agent, 5 min for the
  full run, a time box per check), and writes one readable summary to
  `~/.agent-daemon/verify/<project>/last-summary.md`. A docs-only change, an unsupported
  stack or a project without tests is reported as such, never as a pass. Evidence keeps
  counts, exit codes and scrubbed commands only, for 14 days. Runs as
  `node bin/verify.mjs`, the plugin's `server/verify.mjs` and
  `npx agent-daemon-memory@beta verify`. See [docs/verification.md](docs/verification.md).
- Build: the Claude Code plugin can now carry the verify pack's reference files and an
  `agents/` folder.
- New (verification): trust checks as pure modules under `src/verify/`, for the
  verify engine to call. `trust.mjs` flags tests weakened by a diff (new skip/only/xfail,
  weaker or dropped assertions, broader expected exceptions, snapshot swaps and rewrites,
  early returns, assertions turned into log lines) across JS/TS, Python, Go, Rust and
  Java, reads the git diff (`trustReport`), and proves a fix red to green in throwaway
  worktrees (`redGreen`). `write-targets.mjs` names the paths a shell command writes.
  `mutate.mjs` runs Stryker, mutmut, cargo-mutants, PIT or gremlins on the changed lines
  only, in a throwaway worktree, never installs a tool, and is time-boxed (the whole
  process tree is killed). Shell commands not on a read-only list count as unknown
  writes; refs are resolved to commits so they can't become git options. See
  docs/verification.md, "Trust checks".
- Fix: self-protection no longer stops Python or JavaScript that only reads a path
  (`json.load(open('.claude/settings.json'))` from a heredoc). A path in such code counts as
  a read only when every mention of it is the argument of a known read-only call (`open(p)`
  or `open(p, 'r')`, `Path(p).read_text()`, `os.path.exists`, `os.stat`, `fs.readFileSync`,
  `fs.existsSync`, `fs.statSync`, `require` of a `.json` file); anything else is judged as before.
- Fix: code that extracts an archive, makes a venv or a temp file in, or starts a worker
  from, a folder that holds ad's state is now denied.
- Fix: edit scripts are no longer taken for "code deleting ad's state" because of Python's
  own `del`, a `~`, or the word `rm` in their text; the delete must be a command in a string
  the code runs (`subprocess.run(['rm', ...])`, `os.system('rm ...')`, `.shell rm`).
  Writes to ad's state, host settings, PATH shims and real deletes are judged as before.
- API v2 (additive), so a host such as Agent-Daemon carries no memory code of its own: a light
  `agent-daemon-memory/text` entry (token estimate, brief budget, untrusted line, the
  neutralizers, `safeNoteText`, managed-block read/replace, memory-file listing, host ids;
  no store imports, ~20 ms); `install.adoptLauncher(handlers, { file })` and
  `install.restoreFailOpen()` (user's own terminal); `rules.switch(token)` (lowering needs
  the token); `review.interactive({ offerSafety, afterRules })` (a raw `afterRuleStep`, which
  received the token, is no longer passed through); `review.terminalProof()` (read-only);
  `learnings.forget(token, id, { removeRule })`; `ingest.run({ logReason })`;
  `portability.exportStore({ to })` refuses a newer store, `importStore(token, { from })`.
- API v2 (additive, API_VERSION stays 2), more gaps for hosts: `runCli` takes `appId` (or an ad
  `memory`) so notices name ad's commands (`ad rules …`, `ad safety …`), and `cwd` (no
  `process.chdir`); `review.interactive`'s `onSkillProposal` may decide a skill proposal
  inline (accept and reject still need the review token); read-only `review.held` /
  `heldCount`, `projects.migrateReport`, `recall.brief` and `install.ledger`; the gated
  `projects.migrate(token)`; `learnings.list({ all: true })` for ad's viewer (text always
  rendered safely). `install.adoptLegacy` keeps ad's half of session start (a launcher
  entry plus ad's `--ad-only` entry), writes nothing while the launcher isn't installed,
  and a dry run returns the resulting hooks map.
  Also: `store.sessions.list` rows carry `edits`; `learnings.list` rows carry `derivation`,
  `observedCount`, `retrievalCount`, `sessionId`, `captureRef`, and it takes lists for
  `cwd`/`slug`, `since: { sessionId | captureRef }` and `excludeQuarantinedPending`;
  `routeAdvice.followedSessions({ days })`; `proposals.resolve(token, id, { status, note })`
  (ad only, review token) records the user's decision.
  `agent-daemon-memory/mcp` adds `runServer({ appId, root, home, env, project, host })`
  (in-process stdio), and `SERVER_PATH` takes `--app ad`: replies name ad's commands.
- API v2 (additive, API_VERSION stays 2): read-only list readers for hosts instead of raw
  SQL: `store.sessions.list({ cwd, slug, status, limit })`, `learnings.list({ cwd | slug |
  global, status, category, origin, limit, offset })`, `skills.failures({ skillName, days,
  limit })` and `proposals.list({ status, kind, limit })`; each returns `[]` without a
  SQLite driver; `learnings.list` gives `active` and `pending` notes by default, and only
  ad gets raw text or other statuses. `proposals.record(row)` (appId `"ad"` only, always
  `queued`). `review.remember(token, text, { cwd })` (appId `"ad"` only): the user's note,
  active at once through the CLI remember path; needs a review token under 10 minutes old
  and refuses in an agent's shell or without a terminal.
  `user.representation` takes `scope: "global"` and `safeText` (render as session-start
  does). `agent-daemon-memory/hooks` adds `launcherServes({ host, event, toolName, step,
  home, env, cwd })` (does a live launcher entry in Claude Code's settings serve this event
  for this tool) and `closeHooks()` (waits for in-process `dispatchHook` calls, then closes the store
  they opened). Its matcher check refuses over-long and backtracking patterns.
- API v2: `agent-daemon-memory/hooks` exports `dispatchHook(event, input, opts)`, the
  hook dispatcher run in process (same output as the child process, never exits), and
  `HOOK_PATH`. `runHook` stays. `bin/hook.mjs` is now a thin wrapper around it.
- API v2: `createMemory()` adds `store.sessions` (upsert, digest info, settled
  statuses), `skills`, `routeAdvice`, `stats`, `learnings.search`/`recent`,
  `user.representation` and `projects.slugOf`/`dataDir`/`ensureIgnore`/`markOwnFolder`/
  `ownFolderIsUsers`. Each memory uses its own store and root, not the process default.
- API v2: `createMemory()` adds `ingest.run` (strip private parts, classify, apply and
  write the session log in one call), `ingest.screen`, `ingest.isInjectedContext`,
  `review.archive`/`promote`/`counts`/`interactive`, `rules.remove`, `maintenance.run`
  and `safety.scan`. Archive and remove need a review token and refuse in an agent's
  shell or without a terminal, as the CLI does. `interactive` hands skill proposals to
  the host's `onSkillProposal` callback and leaves them queued.
- A dispatcher entry with `--ad-only` is ad's own: setup and repair never remove,
  rewrite or take it over.
- New CLI verbs `held [accept|release|drop <id>]`, `assign <table>:<id> --project
  <folder>` / `assign --list` and `consolidate [--dry-run] [--apply-merges]
  [--apply-stale]`, the same as `ad memory held|assign|consolidate`. The code moved here
  from agent-daemon (`runtime/src/memory/assign.mjs`, `consolidate.mjs`, `held.mjs`,
  `runtime/src/security/agent-shell.mjs` and their tests, at agent-daemon 37be1db, with
  their history). Their notices name the pinned npx command, or the caller's.
- `runCli(argv, ctx)` takes `ctx.commandName` (how help and notices name the commands,
  e.g. `"ad memory"`; default the pinned npx command) and `ctx.out` (a function or a
  writable that gets each line; default `process.stdout`, `null` for none). Help names it
  in a `Usage:` line. API_VERSION stays 2.
- API v2: `createMemory()` adds `portability.exportStore`/`importStore`/`inspect` (the
  store copy, scoping, content hashes and merge that ad's `runtime/src/portability`
  did with the package's tables directly; import is token-gated, refuses an agent's
  shell and a newer schema, and dry runs write nothing) and `install.entries`/
  `adoptLegacy` (ad's older hook entries on Claude Code and Codex rewritten to launcher
  and `--ad-only` entries, with a backup and ledger items, idempotent). API_VERSION
  stays 2.

## 3.3.0 (beta)

The first release from this repository (npm dist-tag `beta`: `npx agent-daemon-memory@beta`).
The memory product moved here from Agent-Daemon; this repository is now its home,
its Claude Code marketplace and its release pipeline.

- Fix: self-protection no longer asks about a line that only sets a variable from a home
  path built at run time (`export PATH=~/.local/bin:$PATH`, `declare -x`, `typeset`,
  `readonly`, `local`): setting a variable writes no file. Redirects on such a line, startup
  variables and the agent-shell marker are still checked.
- New: work modes. `auto` (default: the agent picks the way of working and keeps going
  between parts), `plan-only`, `read-only`, `guided`, `part-by-part`, `step-through`,
  `nonstop`, `loop`, `parallel`, `commit-each`, `ship`. Choose one with
  `/agent-daemon-memory:mode` or the `$agent-daemon-memory-mode` skill (the new `memory_mode`
  tool, an agent's call, can only tighten and never replaces or clears a mode you set), or say it ("plan first", "just check", "one by one", "go on"): the prompt hook notices
  it in your own typed words, records it for the session and names it in two short context
  lines. A chosen mode wins over a noticed one; a new session starts at `auto`. Only
  `read-only` is enforced: the check before tool calls asks before file and git writes. No
  mode grants permission to commit, push, deploy, delete or spend.

- Fix: `setup` after an install made without a terminal now also switches Claude Code's
  memory server from the record tools to hooks capture (with a backup, as
  `install --capture hooks` does), so `doctor` no longer reports `capture.double`.
- Fix: setup's starter safety policy offer no longer asks `(y/N)` where a yes can't take
  (an editor's terminal, tmux or ssh with no dialog to show): it prints how to turn it on
  from a terminal window of its own and records nothing. "Needs your own terminal" messages
  no longer nest parentheses.
- Fix: user-facing text says the product's name or "the memory hooks" instead of "ad's"
  (doctor, setup, accept, the self-protection block reason).
- Fix: an install whose input ended before the `Continue? [Y/n]` answer (a pipe,
  `</dev/null`, a CI step) died with "unsettled top-level await". It now says no answer
  came, writes nothing and exits 1; add `--yes` to answer it. The starter safety policy's
  offer no longer records a "no" when the input ends: it asks again next time.
- Fix: doctor's Claude Code hooks row (MCP route, hooks not wired) pointed at `install`
  again; it now points at `setup --host claude-code --no-plugin`, the step install itself
  names. The hooks-file row no longer says "ad's hooks".
- Fix: older `ad hook …` entries in a host's hook settings (Claude Code and the others) counted as working
  capture even when `ad` wasn't installed (settings synced from another machine), so
  install turned the record tools off and nothing captured at all. An older entry now
  counts only when its program resolves the way doctor's command.missing resolves it (a
  name on PATH, an absolute path that exists); otherwise setup's own hooks or the record
  tools capture, and install names the entries and the program not found on its shell's
  PATH. The entries are never removed for you. The host's PATH can differ from that
  shell's, so the launcher's hooks check again when they run: an older entry whose `ad`
  resolves there captures, and the launcher's copy of that step passes through.
- Fix: with cwd = HOME, doctor's hooks.routes said every route ran twice: the project's
  `.claude/settings.json` is the user's settings file. Settings files are now read once
  each (same real path, case-folded on Windows and macOS) in doctor, setup, the plugin's
  duplicate guard and the coexistence checks.
- Security: the public API could bypass the human-review gates. `review.token(opts)` and
  `review.guard(opts)` passed caller options through, so an agent's `node -e` could
  stand in for the terminal and the ancestry probe and mint a real token, and
  `createMemory({ env: {} })` or `runCli(argv, { env: {}, isTTY })` dropped the
  agent-shell marker the gates read. The gates now read the real TTY, ancestry probe,
  dialog and `process.env` marker (`src/memory/gate-env.mjs`); test stand-ins work only
  in this repo's own tests (see the next entry). `review.token` takes only
  `{ ask, out }`, `review.guard()` takes nothing, `runCli` drops `isTTY`, and child
  entries (`runHook`, `startServer`) keep the marker. Documented in docs/api.md.
- Security: gate hardening after the review of the above. (1) Any process could set
  `NODE_TEST_CONTEXT`, deep-import `review-service.mjs` and mint a token with stand-ins.
  The published package now has no stand-ins: the build replaces gate-env's seam switch
  with a constant `false`, and a test packs the tarball and runs that exploit against it.
  In this repo the stand-ins also need an in-process arm from a test file
  (`test/arm-seams.mjs`); the environment alone never enables them. (2) `store.open()`
  returned the raw SQLite handle, so any SQL could skip review; it now resolves `true` or
  `false` and never hands out the handle. (3) A trusted terminal started by the desktop
  session (compositor, init, launchd, explorer) under two minutes before `ad review` now
  reads as `unknown` and needs the dialog code: an agent can open one with
  `hyprctl dispatch exec` or `setsid -f`. (4) docs/security.md states the threat model.
- Fix: the history preview's worker (`src/memory/rule-preview-worker.mjs`) was missing
  from this repository and the package, so the rule step's preview never ran. Copied from
  Agent-Daemon (`runtime/src/memory/rule-preview-worker.mjs`, commit d35716d; a single-commit
  file, so no history import). The package build now follows every
  `new URL("./x.mjs", import.meta.url)` child script (quotes or backticks; `.mjs`, `.cjs`,
  `.js`) into its closure, and a test walks
  `src/` so a missing or unbuilt child script fails CI.
- Fix: `open()` refuses a store at a newer schema version on the migrating path too
  (`StoreNewerError`, code `AD_STORE_NEWER`), checked read-only before anything is
  written, and checked again inside the IMMEDIATE transaction the schema and migrations
  run in, so a newer version upgrading in between is still refused. Hooks still exit 0
  and hold the capture in the journal; the MCP record tools journal the note instead of
  erroring, and the server retries a failed scope bind. The read-only version check
  removes the empty `-wal` and the `-shm` it created. Documented in docs/api.md.
- Claude Code has one route: on the plugin route (no `--no-plugin`, no ad hooks),
  install adds no MCP server of its own and prints the `/plugin` lines.
- `repair` fixes ad's own entry whose Node path alone changed (a synced config,
  a versioned Node), so doctor's `command.versioned` fix works.
- The package doctor's `hooks.script` row gives the package's own `repair`
  command and no longer fails doctor for a copy that may go; the readiness fix for
  missing hooks says `setup`; install and setup headers name the package.
- Uninstall's "Left on disk" also lists `projects.json` and the install records.
- Docs: `@beta` for updates until launch; the second host gets five command skills; links
  into Agent-Daemon for pages that live here now point here.
- Docs: every `npx agent-daemon-memory` command under `docs/` and README is
  pinned to `@beta` until launch (a test keeps it so; docs/releasing.md says when to drop it).
- Tool messages print the pinned command (`npx -y agent-daemon-memory@<version> …`):
  doctor's `command.versioned` fix, `remember`'s "Accept it with", and every other fallback.
- npm-only wording no longer points at `ad`: the record tools' replies, report's
  review lines, the help header and install's capture note name the package's own
  commands (ad's wording stays when ad runs it).
- Doctor counts the Claude Code plugin as set up (no "No hosts set up yet"), and
  says "the Claude Code plugin starts `node`".
- `repair` says "repair" in its header, and where its own hooks are set up it says they
  capture once trusted in /hooks (it said "No ad hooks here").
- Uninstall's "Left on disk" lists `hooks/`, `recall/` and `locks/`.
- Corrections the prompt hook captures are correction events too, so report's
  "Corrections captured" matches its week rows: exact repeats of accepted lessons
  count, a lesson shown twice and repeated gets a reword proposal, the event is
  written with the note, and the digest doesn't count the same session again.
- Release: `release-memory.yml` publishes only from `main` (dry runs from any
  branch) in two jobs: npm (OIDC only, skips a version already published) and
  release (GitHub release on the built commit, replaced on re-run; mirrors; the
  plugin tree to `main`). Every pushed tree is unzipped from a checksummed zip.
  When `main` refuses the plugin-tree push, the job opens a pull request, or
  prints the manual steps without failing. A beta GitHub release is a prerelease.
  Checkouts don't keep the token. The `PRODUCT_REPO` variable is gone. Owner steps: [docs/releasing.md](docs/releasing.md).
- A test keeps every version source in step (package template, root package,
  lockfile, CHANGELOG; the committed plugin tree never ahead of them).
- Public API, version 1 (docs/api.md): `agent-daemon-memory` and `/api` (`API_VERSION`, `createMemory`), `/hooks` (`runHook`), `/cli` (`runCli`), `/mcp` (`startServer`). The `exports` map now names only these and `./package.json`: deep imports such as `agent-daemon-memory/src/*` no longer resolve. A contract test snapshots the names and arities and installs the packed package into a temp project.
- New-user install fixes: this repository is now the Claude Code marketplace (`/plugin marketplace add pankaj-mahaur/agent-daemon-memory`, then `/plugin install agent-daemon-memory@agent-daemon`; the plugin tree is committed under `plugins/` and a test keeps it equal to a fresh build: `node scripts/build-host-packages.mjs --sync-marketplace`). Hook lines that setup writes on Windows no longer start with a quoted Node path (PowerShell rejects it): unquoted when it needs no quotes, bare `node` otherwise. On Linux and macOS a host counts as installed only when its command is on PATH (or its config folder exists). Install refuses a Node older than `engines` before writing anything; `--dry-run` no longer creates the locks folder; uninstall removes the `config.toml` and `skills/` folder it created once they are empty; doctor shows `node.path` when the Claude Code plugin can't find `node`.
- Docs: the README is now an install guide (quick start per host, per-OS notes,
  check, update, uninstall, privacy, troubleshooting). Links to pages that now
  live here point here.
- Install no longer writes a version manager's versioned Node path into host configs (shim, system Node or PATH node instead); every reader of a host config dir honours its env override (CLAUDE_CONFIG_DIR and the like) through one helper; doctor flags hook/MCP commands that are missing from PATH, use a versioned Node, or name another OS's path. See docs/install.md (Omarchy, mise).
- The memory product's code, scripts, tests and docs moved here from
  [Agent-Daemon](https://github.com/pankaj-mahaur/Agent-Daemon) with their git
  history. Runtime paths are unchanged (`src/`, `bin/`, `scripts/`, `test/`); the
  package template is `package/` and the docs are `docs/`.
- The release workflow builds and publishes from this repository; the step that
  pushed a separate product repository is gone.
- No behaviour change. Earlier releases are in Agent-Daemon's CHANGELOG.
