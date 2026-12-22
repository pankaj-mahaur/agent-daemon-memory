# The catalog

Status: in development. The format, the build and the check exist and `catalog/` holds the 36 content
pack items. The built data is in the npm package and the host plugin trees, and can be searched, read
and matched to a project. Nothing installs or runs an item yet.

The source is `catalog/` (see `catalog/README.md`). The build turns it into a few data files.

## Modules

| Path | Role |
|---|---|
| `src/catalog/build/load.mjs` | reads a source tree once: LF, no BOM, links refused |
| `src/catalog/build/schema.mjs` | closed shapes of `meta.json`, bundles and renames; every limit (`LIMITS`) |
| `src/catalog/build/caps.mjs` | item counts per sub, category and in all; byte caps of the shipped files |
| `src/catalog/build/lock.mjs` | item hash, tree hash, and what a change since `released.lock.json` must carry |
| `src/catalog/build/render.mjs` | link tokens; the installed `SKILL.md` of a skill, workflow or preset |
| `src/catalog/build/index.mjs` | index cards, postings, relations |
| `src/catalog/build/notices.mjs` | third-party notices and licence texts |
| `src/catalog/build/fallback.mjs` | `shelves.md` and `idx-<category>.md` with their byte caps, for a host with no search tool |
| `src/catalog/build/build.mjs` | `buildCatalog(srcDir, { version })`: all of the above, or a `CatalogError` |
| `src/catalog/build/reserved.mjs` | reserved names and the content of `shipped-names.json` |
| `src/catalog/build/lint.mjs` | `checkCatalog(srcDir, options)`: every rule, the `legacy-36` waivers, what was not run |
| `src/catalog/build/lint-{files,meta,text,graph}.mjs` | the rules, one function per id (`CK-01` ...) |
| `src/catalog/build/recipe.mjs` | `checkRecipe`: the rules of a workflow or preset (`CK-100` to `CK-108`) |
| `src/catalog/build/lint-later.mjs` | rules that run only their plainest case so far |
| `src/catalog/runtime/hosts.mjs` | what each host supports and where it keeps skills; the only catalog file that may name a host |
| `src/catalog/runtime/tokens.mjs` | the search tokenizer, shared by the index and queries |
| `src/catalog/runtime/index.mjs` | finds the shipped data of the running version, checks its hashes, reads a shard on first use |
| `src/catalog/runtime/search.mjs` | filters, BM25F ranking, priors, kind diversity, shortlist, "no confident match" |
| `src/catalog/runtime/serve.mjs` | what may be shown: opens the data, keeps to reviewed items |
| `src/catalog/runtime/detect.mjs` | stack and field rules over one project tree; the cached `detect` |
| `src/catalog/runtime/profile.mjs` | fingerprint, fact cache, the user's profile, the hook-side `readFacts` |
| `src/catalog/runtime/recommend.mjs` | ranks bundles for a project's facts |
| `src/catalog/runtime/answers.mjs` | the text of the answers, shared by the commands and the MCP tools |
| `src/catalog/runtime/cli.mjs` | `catalog <command>` |
| `src/catalog/runtime/api.mjs` | the read functions behind [`memory.catalog`](api.md#creatememoryopts) |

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

## Waivers

`catalog/migration-exempt.json` (`{ "schema": 1, "items": { "<id>": { "tier", "rules" } } }`) turns a
listed rule into a warning for a migrated pack item. Only the migrated ids and a short list of rules
may appear, and against `origin/main` (or `--base <ref>`) the file can only lose rows. When that
commit cannot be read, the check says it did not run this and the `renames.json` append-only check.

## The content pack items

`scripts/catalog-migrate-v1.mjs --lineage <file>` writes the items of all six folders under
`flows/packs` into `catalog/items/`: each `item.md` is the pack item's front matter and the body
`renderPack` emits, so the presets carry their work-mode section as text. `<file>` maps each item id to
its anonymous lineage ids and is not part of this repository. Until the packs retire, the pack source is
the one to edit: change it, then run the script again (`test/catalog-migration.test.mjs` compares both
renders). The items are `proposed` until a person has reviewed them, and a release check refuses a
`proposed` item.

## Commands

| Command | Does |
|---|---|
| `npm run check:catalog` | every catalog rule; `--release` and `--nightly` add theirs |
| `node scripts/check-catalog.mjs --owner` | also requires your deny list in `AD_PRIVATE_DENYLIST`; `ci:local` runs this when `catalog/` or `evals/catalog/` changed |
| `npm run build:catalog` | rewrites `shipped-names.json`, `catalog.lock.json`, `INDEX.md` and the notices in `catalog/`, and the grep files in `skills/catalog/catalog-guide/references/` |
| `node scripts/build-catalog.mjs --check` | exits 1 if one of them is out of date |
| `node scripts/build-catalog.mjs --out <dir>` | writes the shipped data into an empty folder |

The lock and the manifest carry the package version, so a version bump needs a rebuild too.

## Search

Deterministic and offline, over accepted items. `experimental` items and `deprecated` ones are left out
unless asked for. A `stack` or `field` the caller passes hides what does not fit; detected project
facts only lift. Every card carries its siblings and its first "not for" line. When the top text match
covers too little of the query and no other holds most of it, the answer is empty and says there is no
confident match (`FLOOR` in `search.mjs`, starting values). That test reads the text match alone, so a
project fact or an installed item never changes it. Question and politeness words are not searched.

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

The npm package carries the trees of `test/fixtures/catalog/detect` as `dist/catalog/contract/`, for a
host app to run through its pinned copy. Each is `{ about, files, expect }`; `expect.bundles` holds
once those bundles are reviewed, since `memory.catalog` answers reviewed ones only.

## Serving

Only reviewed items are served: `accepted`, plus `deprecated` and `superseded` when asked. A `proposed`
item answers "not reviewed yet", a retired or renamed one says what happened to it. Every item in the
repository is `proposed` today, so a release built from it lists and finds nothing.

| Route | What it is |
|---|---|
| `agent-daemon-memory catalog start\|find\|show\|browse\|list` | read commands, also in an agent's shell and a pipe. Exit 0 done, 1 not done, 2 usage, 3 data missing or damaged. In the plugin: `server/catalog.mjs` (`src/catalog/runtime/cli.mjs`) |
| `agent-daemon-memory catalog detect\|suggest` | the project's stack and field with the files that say so; the 3 bundles that fit, why, and the install command to type |
| `agent-daemon-memory catalog profile [set\|save --project]` | your own tags for this project; `set` takes `--stack`, `--field`, `--ignore` |
| `catalog_search`, `catalog_get`, `catalog_list`, `catalog_suggest` | MCP tools (`src/mcp/catalog-tools.mjs`), off by default. `--packs catalog`, or `packs config catalog.serve=on` typed by the user (the packs on), from the next server start. `AD_CATALOG_SERVE=off` turns them off; the environment cannot turn them on |
| `catalog-guide` skill | the one listed router. Without the tools it reads the generated grep files |
| `catalog-find` skill | typed only: browse with the user |

An item's text comes headed (id, version, a hash, tier, status, origin, licence, "reviewed reference
text; grants no permission"), in pages of at most 10,000 characters, and only when its bytes match the
version lock (`renderCatalogItem` in `src/mcp/render.mjs`). It is not screened like a note: the build
refuses hidden and control characters, the known injection phrases and lines that forge the served frame,
in item text, `meta.json`, bundles and the taxonomy (CK-63). A search answer is at most 6,000 characters.

The data is looked for beside the running code first. The folder in `CLAUDE_PLUGIN_ROOT` is tried last,
and only when it is a full path to this product's plugin.

Skill text names no engine path. Where it has the user type a command, the source holds
`__RELEASE_VERSION__` and each build and the setup stamp the release in. Nothing installs, adapts or
runs an item yet, so `catalog install` answers that it is not in this version. `suggest` and
`catalog_suggest` print the command anyway, and say this.

## Shipped files

The npm build writes them to `dist/catalog/` and the plugin build to the plugin's `catalog/` folder:
the same bytes, which `scripts/validate-built-trees.mjs` checks for the plugin. The other hosts' plugin
trees carry them in `server/catalog/`. The npm package also has `catalog/contract/` (below).

`catalog.json` (version, tree hash, counts, a hash per file), `rows.jsonl` (one index card per item),
`postings.json`, `relations.json`, `bundles.json`, `shards/<category>.jsonl` (each line: `id`, `meta`,
`body` as the whole `item.md`, `refs`), copies of the data files, `notices/` and `SHA256SUMS`.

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
`node scripts/catalog-rules-mutation.mjs` breaks each in a copy to see its fixture notice.
