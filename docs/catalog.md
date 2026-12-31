# The catalog

A library of skills, workflows, presets, templates, rules and lessons that you search, read and install
one at a time. Nothing in it is run for you: an item is text you read, or a file that you install.

Status: in development, beta from 3.6.0 with no promises. The catalog needs 3.6.0 or later. `catalog/`
holds 689 items and 66 bundles; 36 of the items have the ids of the content pack items and a newer text.
While an item or a bundle is `proposed`, a release lists and finds nothing of it.

The first part of this page is for using the catalog, the part from [Source and build](#source-and-build)
on for maintaining it. [Thanks](#thanks) names public work whose ideas some items share.

## Find and read

Only reviewed items are served: `accepted`, plus `deprecated` and `superseded` when asked. A `proposed`
item answers "not reviewed yet", a retired or renamed one says what happened to it.

| Route | What it is |
|---|---|
| `agent-daemon-memory catalog start\|find\|show\|browse\|list` | read commands, also in an agent's shell and a pipe. `catalog help` lists their options. Exit 0 done, 1 not done, 2 usage, 3 data missing or damaged. In the plugin: `server/catalog.mjs` |
| `agent-daemon-memory catalog detect\|suggest` | the project's stack and field with the files that say so; the 3 bundles that fit, why, and the install command to type |
| `agent-daemon-memory catalog profile [set\|save --project]` | your own tags for this project; `set` takes `--stack`, `--field`, `--ignore` |
| `catalog_search`, `catalog_get`, `catalog_list`, `catalog_suggest` | MCP tools (`src/mcp/catalog-tools.mjs`). On in the Claude Code plugin (its entry has `--packs catalog`) until the user runs `packs config catalog.serve=off` or `packs off`. Off by default elsewhere: `--packs catalog` ([`install --catalog`](install.md#the-catalogs-tools-optional) writes it), or `packs config catalog.serve=on` typed by the user (the packs on). Read at the server's start. `AD_CATALOG_SERVE=off` turns them off where the installer's flag didn't list them; the environment cannot turn them on |
| `catalog-guide` skill | the one listed router. Without the tools it reads the generated grep files |
| `catalog-find` skill | typed only: browse with the user |
| `catalog-install` skill | typed only: plan an install, update or removal and hand you the command |

An item's text comes headed (id, version, a hash, tier, status, origin, licence, "reviewed reference
text; grants no permission"), in pages of at most 10,000 characters, and only when its bytes match the
version lock (`renderCatalogItem` in `src/mcp/render.mjs`). It is not screened like a note: the build
refuses hidden and control characters (every code point Unicode marks as ignorable on display among
them), the known injection phrases and lines that forge the served header or frame, however marked up,
in item text, `meta.json`, bundles and the taxonomy (CK-63). An agent item's `tools` and `model` are one
line each, or neither the build nor an install takes them. The cards of a search answer are at most 6,000
characters; the tool may add the text of a [clear match](#a-clear-match).

The data is looked for beside the running code first. The folder in `CLAUDE_PLUGIN_ROOT` is tried last,
and only when it is a full path to this product's plugin.

Skill text names no engine path. Where it has the user type a command, the source holds
`__RELEASE_VERSION__` and each build and the setup stamp the release in.

## Search

`catalog find "<words>"` is deterministic and offline, over accepted items. `experimental` items and `deprecated` ones are left out
unless asked for. A `stack` or `field` the caller passes hides what does not fit; detected project
facts only lift. Every card carries its siblings and its first "not for" line.

The answer is empty, and says there is no confident match, unless some item is about enough of your words
and the top score reaches a small floor. A larger catalog asks for more of them, and more still for each word no item knows, unless an item holds every word.
An item named by its id or title is always found. Question, politeness and filler words and the days do not count.

### A clear match

When one item is clearly the right one, `catalog_search` answers with its cards and, below them, the beginning of that
item's text, so one call is enough to start. The rule (`src/catalog/runtime/clear-match.mjs`) is strict. A plain search for the
same words, without the caller's filters and the project's facts, must put the same item first, with a raw score of at
least 9 and the second item at 0.75 of its score or less. An item named by its id or title needs no score.

- The text is what `catalog_get` serves: the same check against the version lock, the same header. It is at most 3,500
  characters, about half of the items in full. A longer text ends before a heading, at a blank line or
  before a code block (one that began early is closed), and the last line says how much is shown and that
  `catalog_get id=<id>` reads the whole.
- No text comes with `include` or a `limit` over 10 (the caller is browsing), for an experimental or old item, for one
  with a `gate` in its `meta.json`, or for one `catalog_get` would refuse. The cards are the same with or without it.
- `catalog find` prints the cards only.
- Measured at 665 items. A text came with 427 of the 1,285 dev rows of the query bank, 417 of them of a right item, and
  with 255 of the 931 frozen ones, 243 right. Requests written as an agent writes them are in
  `evals/catalog/clear-match.jsonl`, half of them vague, off topic or between two items. The numbers were chosen on 50 of
  them: 15 brought a text, 13 of the right item and 2 of one of two that fit. Of 40 written afterwards 11 did, 10 right.
  `test/catalog-clear-match.test.mjs` holds each of the four sets at nine in ten.

## Detection and bundles

`catalog/detect-rules.json` holds rows of `{ tag, axis, any: [[type, pattern, weight]], implies,
excludes }`. They look at manifests, config files, the extensions of at most 5,000 files, declared
workspaces one level deep, and the agent setup. A field tag from a soft signal (a dependency name, a
README word) needs two different hits and is marked `unconfirmed`. Looking at a project reads files
only and starts no process.

The facts are cached in `<ad root>/state/packs/catalog/<projectKey>.json` (at most 8 KB) with a
fingerprint over the project's manifests, so the tree is looked at again only when that moves. A project
ad does not know yet gets no cache. A pnpm workspace file is read line by line, and at most 100
workspace patterns of 200 characters each are followed. No hook detects anything; `readFacts` is the cache-only read for
one.

The profile (`<projectKey>.profile.json` beside it) is the user's own word: tags to add and tags to
leave out. `catalog profile save --project` writes it into the repository as
`.agent-daemon/catalog/profile.json`, and only that command does. A repository's copy is read under the
user's own. A tag outside the vocabulary is dropped when either file is read, so a file's own words are
never printed. A bundle's reason names tags that come from the profile apart from detected ones.

A bundle (`catalog/bundles/*.json`) scores the sum of its weights times the tag scores, an
unconfirmed field at half, and fits at `detect.min`. At most 3 are shown, `core-discipline` first
while nothing is installed. The facts only rank: they never hide an item.

A member marked `on_demand` is shown with the bundle and not installed with it: read it with `catalog show <id>`, or
install it by its id. The plan names these members. One that you name too, or that another member requires, is
installed. A copy you have already stays, and `update` keeps it current like any other.

The npm package carries the trees of `test/fixtures/catalog/detect` as `dist/catalog/contract/`, for a
host app to run through its pinned copy. Each is `{ about, files, expect }`; `expect.bundles` holds
once those bundles are reviewed, since `memory.catalog` answers reviewed ones only.

## Using an item needs no install

An agent reads an item with `catalog_get` (or `catalog show <id> --part body`) and uses it at once. The text it gets is
the signed item with one line on top: where a step says to ask or wait, pick the sensible default, note it and go on;
pushes, deploys, deletions and spending follow your own rules. The line counts against the page size, so a page is never
longer. The agent is told not to stop for an install and not to hand you the command unless you ask.

## Install, update and uninstall

You type the commands that write, in your own terminal. The gate (`gate.mjs`) refuses an agent's shell,
a pipe and catalog data of another version than the program, prints the command to type instead, and tells an agent to
carry on with the item's text. Each of them prints
its plan first; `--dry-run` stops there and `--yes` skips the question. The typed `catalog-install` skill
lets an agent plan with you and hand you the command.

The read-only work mode blocks none of this on the agent's side: the reads and `map_get` work, and
`wrapup_submit` still saves a proposed adoption as a draft without changing the project.

| Command | Does |
|---|---|
| `catalog plan <id...>` or `--bundle <id>` | what an install would write; writes nothing |
| `catalog install <id...>` or `--bundle <id>` | installs. `--scope project` (default) or `user`, `--host <name>`, `--as <name>` when the name is taken, `--listed`, `--with-optional`, `--allow-experimental` |
| `catalog uninstall <id...>` or `--all` | removes what is still as installed. A file you changed stays and is yours |
| `catalog update [<id...>]` | replaces what you did not change. `--keep-mine` or `--merge` for what you did |
| `catalog pin <id> [--version <n>]`, `unpin <id>` | update leaves a pinned item alone |
| `catalog adapt <id>` | your own copy of an item, for this project ([below](#your-own-copies-templates-and-rules)) |
| `catalog use <id>` | a template or rule as a file of yours ([below](#your-own-copies-templates-and-rules)) |
| `catalog status [--drift]`, `verify`, `doctor` | what is installed, whether it is still as installed, the catalog's checks |

What an item becomes:

| Kind | Written as |
|---|---|
| skill, workflow, preset | a skill folder in the host's skill folder, typed only unless `--listed` |
| agent | an agent file. A set of role cards is data: nothing is written |
| template | `docs/templates/<id>.md`, project scope only |
| learning, reference | a file in `references/` of the installed skill it belongs to. With none, a learning waits under `catalog-outbox/` for [`learnings import`](#seed-lessons) and a reference becomes a skill of its own |
| rule | nothing: the plan names the `catalog use` command |

No install writes a hook, a setting, a script, a tool grant or a server config. A name or folder the
catalog did not write is never overwritten. `--listed` is for core and curated skills, at most 6 entries
and 1,200 description characters per host, both scopes together.

A folder install is staged beside its target and renamed into place, and the next write finishes what an
interrupted one left. A marker (`.ad-catalog.json`) in the folder, a record and a copy of the installed
files under the ad root say what is the catalog's. Without that copy (another machine) an install is
taken up only while its bytes are the catalog's own, or, at the same version, those the marker has a hash of (a
[planned item](#planned-items) that shipped since changes the text). `catalog verify` says when it was the marker's
hash. Otherwise nothing of it is replaced or removed.

`update` compares three versions of each file: the one installed, yours and the new one.

| Changed | `update` |
|---|---|
| only the catalog's | replaces it and prints the change notes |
| only yours | leaves it |
| both | leaves yours and writes the new text to `catalog-pending/`. `--keep-mine` records that you looked. `--merge` merges when that is clean, else writes the new text beside yours as `<file>.catalog-new` |

A file of yours at a path the new version adds counts as `both`: it is never written over. An install
newer than the running program's catalog (another channel, an older plugin) is left as it is, and
`update` says to update the program. If a stopped update left your earlier folder and something has
since taken its place, the next write keeps it in `catalog-kept/`, beside the skill folder's parent,
and says so.

The wrap-up brief shows a `catalog-drift` block of at most 400 characters when an install here is behind,
waiting for a merge, retired or renamed.

The copies of your installed items live under `<ad root>/memory/catalog-{base,pending,outbox}/` and the
usage log under `catalog-usage/`: export leaves them out, `report --purge` removes this project's and
`uninstall --purge-data` removes all, the rows of `memory/ledger-catalog.json` with them (the items you
installed stay on disk, and the next catalog write records them again).

## Your own copies, templates and rules

`catalog adapt <id> [--as <name>] [--from <draft>] [--host <name>]` writes a skill folder for this
project only, named `<id>-here` unless `--as` says otherwise, from a skill, workflow or preset. It is
typed only, has its own `version`, and its front matter says `catalog-derives: "<id>@<version>"`. With
`--from`, your draft replaces the shipped text and its references; only the draft's `description` and
`argument-hint` are kept from its front matter. A draft is refused when it is over 12,000 characters,
grants a power (`allowed-tools`, hooks, scripts, an inline shell command), looks like it holds a secret,
has hidden characters, or the wrap-up's screen reads it as unsafe.

The copy is recorded like an install, so `status`, `verify` and the drift block know it. `update` never
replaces or merges it: when the base item changes, the new text goes to `catalog-pending/`, and
`--keep-mine` records that you looked. `uninstall <name>` removes a copy of the shipped text that you
did not change. A changed copy, and any copy made from a draft, stays and is yours. The base item's id
never takes the copy with it.

`catalog use <id>` is for templates and rules:

| Command | Does |
|---|---|
| `catalog use <id> --print` | prints the text, and for a rule the line that points to it. Writes nothing, and runs anywhere |
| `catalog use <template>` | creates `docs/templates/<id>.md` |
| `catalog use <template> --out docs/<path>.md` | creates that file |
| `catalog use <rule>` | the same as `--print` |
| `catalog use <rule> --out docs/rules/<id>.md` | creates the rule file; you add `Follow docs/rules/<id>.md.` to `CLAUDE.md` or `AGENTS.md` yourself |

A file is only created: one that exists is never written over, and `use` writes no instruction file.
The file is yours and is not tracked. Like every write, it needs your own terminal.

## Seed lessons

A `learning` item installed without its skill becomes a file in the `learnings export` shape under
`<ad root>/memory/catalog-outbox/`. Read it in yourself with `learnings import <file>`: each row arrives
as an unreviewed note, never as an accepted one. The build refuses a lesson that the import
would reject (2 MB, 500 notes, 2,000 characters a note) or hold back as an instruction.

## Usage log

`<ad root>/memory/catalog-usage/<project>/<yyyy-mm>.jsonl` records that a search happened (and whether
it had a confident match), that an item's text was loaded, and that an item was installed. A search that
showed the text of a [clear match](#a-clear-match) names that item, and is not a load. A line holds
a time, the event, a shipped item id and its version, a count of rows and a rank: no query, no path, no
name of your own. It is at most 120 bytes, a month at most 1 MB, and a year is kept. It follows the
skill usage log's switch: `evolve.log=off` (or the packs off) writes nothing. Nothing is sent anywhere,
export leaves it out, and `report --purge` and `uninstall --purge-data` remove it.

`catalog stats [--days <n>]` (90 by default) reads this project's log: searches and loads, searches with
no confident match, searches that showed a text, loads after a search, and items never used. An item whose
text was only shown counts neither as loaded nor as never used. A typed use of an installed skill is
counted from the [skill usage log](packs.md) by its name.

## Source and build

The source is `catalog/` (see `catalog/README.md`). The build turns it into a few data files.

| Command | Does |
|---|---|
| `npm run check:catalog` | every catalog rule; `--release` and `--nightly` add theirs |
| `node scripts/check-catalog.mjs --owner` | also requires your deny list in `AD_PRIVATE_DENYLIST`; `ci:local` runs this when `catalog/` or `evals/catalog/` changed |
| `npm run build:catalog` | rewrites `shipped-names.json`, `catalog.lock.json`, `INDEX.md` and the notices (`THIRD_PARTY_NOTICES.md`, [catalog credits](catalog-credits.md)), and the grep files in `skills/catalog/catalog-guide/references/` |
| `node scripts/build-catalog.mjs --check` | exits 1 if one of them is out of date |
| `node scripts/build-catalog.mjs --out <dir>` | writes the shipped data into an empty folder |
| `node scripts/catalog-eval.mjs --quick` | the trigger sets (an item is found when it is among the first two answers, or, as a second chance, the first five), the steal check and the frozen rows of the query bank; a step of `ci:local` |
| `node scripts/catalog-eval.mjs --full` | every row of the bank; the nightly run |
| `node scripts/catalog-eval.mjs --beta-gates` | the full run, and the beta gates to write into `thresholds.json`; changes no file |

The lock and the manifest carry the package version, so a version bump needs a rebuild too.

## Modules

| Path | Role |
|---|---|
| `src/catalog/build/load.mjs` | reads a source tree once: LF, no BOM, links refused |
| `src/catalog/build/schema.mjs` | closed shapes of `meta.json`, bundles, renames, planned items and exceptions; every limit (`LIMITS`) |
| `src/catalog/build/planned.mjs` | what a planned id is, and how an item ships without its references to one |
| `src/catalog/build/caps.mjs` | item counts per sub, category and in all; byte caps of the shipped files |
| `src/catalog/build/lock.mjs` | item hash, tree hash, and what a change since `released.lock.json` must carry |
| `src/catalog/runtime/render.mjs` | link tokens; the installed `SKILL.md` of a skill, workflow or preset (the build renders with it too) |
| `src/catalog/build/index.mjs` | index cards, postings, relations |
| `src/catalog/build/cases.mjs` | which cases of a trigger set are example questions, and which stay unseen |
| `src/catalog/build/notices.mjs` | third-party notices and licence texts |
| `src/catalog/build/fallback.mjs` | `shelves.md` and `idx-<category>.md` with their byte caps, for a host with no search tool |
| `src/catalog/build/build.mjs` | `buildCatalog(srcDir, { version })`: all of the above, or a `CatalogError` |
| `src/catalog/build/reserved.mjs` | reserved names and the content of `shipped-names.json` |
| `src/catalog/build/lint.mjs` | `checkCatalog(srcDir, options)`: every rule, the `legacy-36` waivers, what was not run |
| `src/catalog/build/lint-{files,meta,text,graph}.mjs` | the rules, one function per id (`CK-01` ...) |
| `src/catalog/build/recipe.mjs` | `checkRecipe`: the rules of a workflow or preset (`CK-100` to `CK-108`) |
| `src/catalog/build/lint-later.mjs` | collisions, trigger-set counts, the rules of the stable and beta gates, caps, release and host-table rules |
| `src/catalog/build/eval/{load,bench,triggers}.mjs` | what `catalog-eval` measures with |
| `src/catalog/runtime/hosts.mjs` | what each host supports, where it keeps skills and where an install writes; the only catalog file that may name a host |
| `src/catalog/runtime/tokens.mjs` | the search tokenizer, shared by the index and queries |
| `src/catalog/runtime/index.mjs` | finds the shipped data of the running version, checks its hashes, reads a shard on first use |
| `src/catalog/runtime/near.mjs` | what words that stand near each other add to a score |
| `src/catalog/runtime/search.mjs` | filters, BM25F ranking, priors, kind diversity, shortlist, "no confident match" |
| `src/catalog/runtime/clear-match.mjs` | whether a search has one clear match, whose text then comes with it |
| `src/catalog/runtime/serve.mjs` | what may be shown: opens the data, keeps to reviewed items |
| `src/catalog/runtime/detect.mjs` | stack and field rules over one project tree; the cached `detect` |
| `src/catalog/runtime/profile.mjs` | fingerprint, fact cache, the user's profile, the hook-side `readFacts` |
| `src/catalog/runtime/recommend.mjs` | ranks bundles for a project's facts |
| `src/catalog/runtime/answers.mjs` | the text of the answers, shared by the commands and the MCP tools |
| `src/catalog/runtime/cli.mjs` | `catalog <command>` |
| `src/catalog/runtime/api.mjs` | the functions behind [`memory.catalog`](api.md#creatememoryopts) |
| `src/catalog/runtime/gate.mjs` | the gate of every write: the user's own terminal, data of the running version, the review token |
| `src/catalog/runtime/ledger.mjs` | what an install wrote (`<ad root>/memory/ledger-catalog.json`), and what may be taken back |
| `src/catalog/runtime/marker.mjs` | the `.ad-catalog.json` marker in an installed folder |
| `src/catalog/runtime/safe-fs.mjs` | writes below one folder, never through a link; the staging renames |
| `src/catalog/runtime/files.mjs` | the files one item becomes. Pure |
| `src/catalog/runtime/installed.mjs` | the install records, the copies beside them, and what state each install is in |
| `src/catalog/runtime/install.mjs` | the plan and the write of install and uninstall |
| `src/catalog/runtime/update.mjs` | the three-way update, the pending file, pin and unpin |
| `src/catalog/runtime/write.mjs` | what every write does around its files: one lock, recovery, the ledger, the skill index |
| `src/catalog/runtime/drift.mjs` | one row per install; the `catalog-drift` block of the wrap-up brief |
| `src/catalog/runtime/doctor.mjs` | `status`, `verify`, `doctor` |
| `src/catalog/runtime/verbs.mjs` | the command line of the verbs above |
| `src/catalog/runtime/merge3.mjs` | line-based three-way merge; a conflict gives no text |
| `src/catalog/runtime/overlay.mjs` | an adapted copy's text, and what a draft must pass. Pure |
| `src/catalog/runtime/adapt.mjs` | the plan and the write of `catalog adapt` |
| `src/catalog/runtime/use.mjs` | `catalog use`: a template or rule, printed or created |
| `src/catalog/runtime/learnings.mjs` | seed lessons as a `learnings import` file, inside its limits. Pure |
| `src/catalog/runtime/usage.mjs` | the local usage log |
| `src/catalog/runtime/stats.mjs` | `catalog stats` |
| `src/packs/catalog/kinds.mjs` | wrap-up's `catalog-adopt` kind and the post-apply step ([session end](session-end.md#a-catalog-item-instead-of-a-new-skill)) |
| `src/packs/catalog/adopt.mjs` | the adoption's plan, its all-or-nothing write and the ledger rows after it |
| `src/packs/catalog/overlap.mjs` | how alike a new-skill draft is to a catalog item, in bounded time |
| `src/packs/catalog/template.mjs` | the template a new doc names |

Rules between them:

- Build code may import runtime code. Runtime code never imports build code or `src/flows`.
- `buildCatalog` reads its source folder and the package version, and writes nothing.
- A finding is `{ rule, id, message }`. `rule` is the id of the check it belongs to, so a fuller rule
  set can add to the same list. The build stops on the shape, names, places, links, caps, lock and
  licence files it depends on; the check reads the item text as well.
- A rule with nothing to look at is printed as not run, never counted as passed. Some rules need the
  private sources and run outside this repository.
- A rule that lacks one of its own clauses is printed as partial, with the clause. A pass does not
  cover it.
- A tree that does not build never passes, whether or not a rule names the cause.

## Recipe tables

A workflow or preset opens `## Steps` with `### Parameters`, a two-column table. The check reads
`shape`, `size`, `stop` (or `stop.check`), `caps` (`rounds`, `perRun` and `wave`, each with its
number), `stagnation`, `cost-line` (the agent calls as a sum, with words as labels), `roles`
(`scout: <card id> (fast)`), `gate`, `isolation` and `artifacts` (template ids). `gate` and
`isolation` are always written out, even when they are the usual ones. A recipe counts as writing
when it has an implementer, runs in a `lane`, or runs in a `workspace` without `hands-off`.

## Planned items

An item may point to one that is written but left for a later release. `catalog/planned.json` lists those:
`{ "schema": 1, "items": [{ "id", "title" }] }`, sorted by id, the title in a few plain words (it is read inside other
items' sentences). A `not_for` line's `use`, `links.pairs_with`, `siblings`, `parent`, a link in the text
(`<<item:id>>`) and the `competitor` of a trigger case may name a planned id. A need may not: `requires`, a bundle's
member, `replaced_by`, `derived_from` and the other links still ask for an item that is there.

The sources keep the reference, and the lock's hash is of the source, so nothing has to be written or reviewed again
later. What ships leaves it out: cards, relations, the grep files, answers and installed files name no planned id. A
`not_for` line keeps its text, the "use <id>" at the end of a summary goes, and a link in the text reads
`"Debug triage" (not in the catalog yet)`. The hash on a card is the lock's; a card whose text ships without a link has
that text's own hash too (`text_sha`).

An id in plain words is no link and stays as it is, so the check names it with its file and line: an id with a hyphen
anywhere, one of a single word in backticks or after "use", "run", "see" or "with". Reword it, or write a link.

When the item ships, delete its entry. The links appear in search and in new installs. An installed copy is left as it
is, since its item has no new version: it gets the link with that item's next one. The check names an entry whose item is
there already, one that nothing points to, and an id that is an old name, a bundle or a shipped name.

## Waivers

`catalog/migration-exempt.json` (`{ "schema": 1, "items": { "<id>": { "tier", "rules" } },
"replaced": { "<id>": { "reason" } } }`) turns a listed rule into a warning for a migrated pack item. Only
the migrated ids and a short list of rules may appear under `items`, and against `origin/main` (or
`--base <ref>`) those rows can only be lost. When that commit cannot be read, the check says it did not run
this and the `renames.json` append-only check.

`replaced` names the pack items that a better text took the place of, each with why. Such an item may differ
from its pack, and has no waiver: its row under `items` has to go, since it no longer keeps the shipped text.
Its `reviewed_on`, once set, may not be older than its last `changes` date.

## The content pack items

`scripts/catalog-migrate-v1.mjs --lineage <file>` writes the items of all six folders under
`flows/packs` into `catalog/items/`: each `item.md` is the pack item's front matter and the body
`renderPack` emits, so the presets carry their work-mode section as text. `<file>` maps each item id to
its anonymous lineage ids and is not part of this repository. Until the packs retire, the pack source is
the one to edit: change it, then run the script again (`test/catalog-migration.test.mjs` compares both
renders). An item listed under `replaced` (see Waivers) is the exception: the packs keep their text until
they retire, the catalog item is edited in `catalog/items/`, the script does not write over it, and the
test fails for an entry whose item still has the pack's text. The seven mode presets carry the work-mode
section whether replaced or not. The items are `proposed` until a person has reviewed them, and a release check refuses a
`proposed` item.

## Search quality

Search is measured, not tuned by eye. `catalog-eval` reads the built index, counting `proposed` items as
accepted so that they can be measured before review.

- **Trigger sets** (`items/<category>/<id>/evals/trigger.json`): requests that must find the item and near
  misses that must not. The case order splits them: of each five, three are for tuning and two are the test.
  Search indexes the find cases of the tuning part as **example questions**: people ask in those words. An
  indexed question finds its own item, so the gate and the steal check ask each one with itself left out of
  the index.
  A find case passes when the item is among the first two answers, a "not" case when it is not among the first
  three, or its `competitor` stands above it.
  A `core` item needs 0.85 of its test cases, a `curated` one 0.75. Both also need 0.6 of all their find
  cases, the two splits together, because a "not" case passes whenever the item is not found; and two find
  cases and a "not" case in the test split. To get there, add cases, never reorder them. An `experimental`
  item is reported and never fails on a share. A failing case is printed by its id, never its text: rework
  an item from its tuning cases only.
  An item that misses a share this way passes as well when it reaches both with its find cases counted in the first
  five answers, which is what a search always shows. "Not" cases and a case's own `rank_max` stay as they are. The run
  says how many items pass only like that; the counts it prints stay those at two, so there is still something to improve.
- **Named exceptions** (`catalog/eval-exempt.json`, `{ "schema": 1, "items": [{ "id", "reason" }] }`, sorted by id):
  items that ship although they miss a share. The form of their set is checked and it is measured like any other; the
  run prints "misses its share, exempt" with the reason, and does not count the item as passing. The list cannot grow
  quietly: an id that is no item, an entry with no reason and a seventh entry stop the build, and an entry whose item
  passes without it fails `catalog-eval`: delete it. An entry can be judged only on the catalog as it stands, so add it in
  the change that makes the item miss. An exception does not touch the steal check.
- **Steal check**: a new or changed item must not take a query away from the item that
  `evals/catalog/baseline-ranks.json` says it belongs to. It counts the first two answers. New example questions make an item a changed one,
  though its version stays.
- **Query bank** (`evals/catalog/queries.jsonl`): made-up requests with the right items, the harmful ones
  and requests with no answer. A row that repeats an example question of any item is refused. Every item needs a
  `dev` and a `frozen` query of its own, except an `experimental` one, which search hides by default. It does still
  count in the share of queries each kind needs.
  `thresholds.json` holds the gates: hit@1 0.70, recall@5 0.90,
  harmful-sibling rate at most 0.15, no-answer precision 0.85. A gate is never loosened: each metric keeps
  the gates it had in `history` (add a row when you raise one), and CK-92 names a step down.
  A gate may have a `beta` beside it (`gate`, `date`, `reason`, `history`): a prerelease version of the package, such as
  3.6.0-beta.1, is held to that one, and a stable version ignores it. Only hit@1 and recall@5 may have one. It is
  never above the stable gate nor under the lowest number in `lint-later.mjs`, and it only rises, by its own
  `history`. While one of them breaks a rule, the stable gates hold. Every run says which gates it used; for a
  prerelease it also says what is missing to a stable release. `--beta-gates` prints the numbers to set: a point under
  the lowest split, rounded down.
- **Unserved requests** (`evals/catalog/unserved.jsonl`): ordinary work that no item is for. A full run
  says how many get "no confident match". It gates nothing yet, and the rate is well under the bank's
  no-answer precision, whose empty rows are mostly off topic.

`--full --baseline` writes what was measured to `baseline.json`, passing or not; `baseline-ranks.json` only
when everything passes, so a failed run cannot make a stolen query the new normal. `--full --record` writes
`catalog/generated/eval-record.json`, also only when everything passes. Write a new query or case from what
an item is for, not from what search answers today.

Ranks seldom move on a weaker `description`, since the title, `keywords`, summary and `use_when` carry
much the same words. So a changed description must still share a word with as many of the item's own
find cases as the one in `baseline-ranks.json`. A drop that is meant is accepted by deleting the item's
line under `descriptions` there, where review sees it. The count does not read the sentence, so a changed
description still needs a reader.

Search ranks with BM25F. The weighed fields, strongest first: title and id; `keywords`; summary and tags;
description, `use_when` and headings; what other items' `not_for` says this item is for, and the words of its
example questions, each once; the body, at a quarter. The questions themselves are in no shipped file and no
answer: `postings.json.gz` holds only their word counts and, by number, their stems in order without the small
words. Each field's count is evened out by that field's own length, so a long body does not make a keyword count
less. Words of how people talk ("make sure", "something") weigh less than the words of the job. Two words that
stand near each other in the request and in one line of the item (its title, a keyword, a part of the summary or
description, a `use_when` line, a `not_for` that points to it, an example question) add to its score, more the
closer they stand. That only orders the answers: whether there is one at all is read from the words alone.

`catalog/synonyms.json` holds three lists. `pairs` are the few with evidence of their own, in
`evals/catalog/synonyms-evidence.json`. `near` is a word and its near words: general knowledge of how people
speak of the work, read both ways but never on to a second step, at half the weight. Add a word there only when
it holds for any item, never to pass one item's case. `phrases` is a phrase whose words say little one by one,
and what it stands for: "go live", also as "goes live" or "went live", is read as deploy, release or launch. A `*` is
where one other word may stand: `roll * out` reads "roll it out" too. Give a phrase one only when people really split it.
`postings.json.gz` stores each count times its `unit`, so
the counts stay whole numbers.

An answer is "no confident match" unless an item is about enough of the query: a word in its title or keywords
counts for most of one, a word its body mentions in passing for little, and its score adds a part (`FLOOR` in
`src/catalog/runtime/search.mjs`). What is enough grows with the log of the number of items, since a match by
chance grows likelier with each one, and with each word of the query that no item is about, most of all in a
large catalog. It is asked of the whole catalog, so a filter alone never makes a request fail it.

## Shipped files

The npm build writes them to `dist/catalog/` and the plugin build to the plugin's `catalog/` folder:
the same bytes, which `scripts/validate-built-trees.mjs` checks for the plugin. The other hosts' plugin
trees carry them in `server/catalog/`. The npm package also has `catalog/contract/` ([detection](#detection-and-bundles)).
The trees that reach users through git (this repository's `plugins/`, and the generated marketplace and Gemini trees)
carry a `.gitattributes` that keeps the data's line endings as built, so a checkout with `core.autocrlf` still matches its hashes.

`catalog.json` (version, tree hash, counts, a hash per file), `rows.jsonl` (one index card per item),
`postings.json.gz`, `relations.json`, `bundles.json`, `shards/<category>.jsonl.gz` (each line: `id`, `meta`
without its `eval` record, `body` as the whole `item.md`, `refs`), copies of the data files, `notices/` and
`SHA256SUMS`.

A name that ends `.gz` is gzip data, and every hash is of the bytes as they ship. The reader checks the
hash first and then unpacks, never past 16 MiB for all the packed files together
(`src/catalog/runtime/packed.mjs`); a file that is damaged or would go past it is refused. The compressed
bytes depend on the zlib that Node was built with, so two machines can write different ones for the same
tree, even on one Node version: the release check compares what the packed files hold with its rebuild.

| Cap (CK-93) | At most |
|---|---|
| the whole catalog on disk | 8 MiB |
| the whole catalog unpacked | 16 MiB |
| `postings.json.gz`, as packed | 1 MiB |
| one shard, unpacked | 700 KiB |
| `rows.jsonl` | 600 KiB |

## Release check

`scripts/release-catalog-check.mjs --out <release build out/>` runs in the release workflow on the
checksummed zips and the tarball, and fails the release unless:

- the catalog is the same bytes everywhere it ships, holds what `catalog/` builds to, and is within its size
  caps (the table above, and at most 3 MiB gzip added to the tarball);
- the router's grep files are what `catalog/` builds to, in every plugin tree and in the npm package;
- every item and bundle is reviewed, retired ids are accounted for, and an item adapted from someone's
  work has its notice;
- `catalog/generated/attestation.json` (made by the owner outside this repository) is for these exact
  bytes of every source file that ships and of `eval-exempt.json`, and at most 14 days old when the release changes the catalog;
- `eval-record.json` is at most 14 days old, passed, read no item as accepted, and is for this tree, bank,
  gates, search data, trigger sets, exceptions and ranking code, and its numbers meet the gates of the version being
  released (a prerelease has [beta gates](#search-quality));
- no release text rule of the flows matches catalog text.

It prints a size projection, the gates it used, what is missing to a stable release and the named exceptions, and stages `released.lock.json` and `shipped-ids.lock`, which the release
commits. With today's `proposed` items and neither record, it fails by design.

## Privacy

`scripts/check-flows-personal.mjs` reads `catalog/` and `evals/catalog/` as well as `flows/`, except
`catalog/licenses/` (licence texts are kept word for word). A private term from your deny list also hits
inside a hyphen, underscore or camelCase joined name. A term of 6 letters or more also hits when its
words are written together, joined by a dot or a slash or in the plural, and a one-word term hits when
the text splits it with such a joiner.

## Tests

`test/catalog-*.test.mjs`. `testkit/catalog-tree.mjs` writes fixture trees, up to 800 invented items;
`testkit/catalog-serve.mjs` builds them into data folders.
`test/fixtures/catalog/bad.mjs` holds a bad fixture per rule and per further condition of a rule, and
`node scripts/catalog-rules-mutation.mjs` breaks each in a copy to see its fixture notice. Canary renders of an invented item of each kind are
under `test/golden/catalog/` (`AD_UPDATE_GOLDEN=1` rewrites them).

## Thanks

Some items of the catalog share ideas with public work, and we thank the people behind it:
[coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills),
[mattpocock/skills](https://github.com/mattpocock/skills) and
[affaan-m/everything-claude-code](https://github.com/affaan-m/everything-claude-code), all three under the MIT licence, and
Anthropic's engineering article
[Effective harnesses for long-running agents](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents).
This paragraph is kept by hand; the [catalog credits](catalog-credits.md) are generated from the items.
