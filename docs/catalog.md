# The catalog

Status: in development. The format, the build and the check exist and `catalog/` holds the 36 content
pack items. The built data is in the npm package and the Claude Code plugin; nothing reads or serves it
yet.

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
| `src/catalog/build/build.mjs` | `buildCatalog(srcDir, { version })`: all of the above, or a `CatalogError` |
| `src/catalog/build/reserved.mjs` | reserved names and the content of `shipped-names.json` |
| `src/catalog/build/lint.mjs` | `checkCatalog(srcDir, options)`: every rule, the `legacy-36` waivers, what was not run |
| `src/catalog/build/lint-{files,meta,text,graph}.mjs` | the rules, one function per id (`CK-01` ...) |
| `src/catalog/build/recipe.mjs` | `checkRecipe`: the rules of a workflow or preset (`CK-100` to `CK-108`) |
| `src/catalog/build/lint-later.mjs` | rules that run only their plainest case so far |
| `src/catalog/runtime/hosts.mjs` | what each host supports and where it keeps skills; the only catalog file that may name a host |
| `src/catalog/runtime/tokens.mjs` | the search tokenizer, shared by the index and, later, by queries |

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
| `npm run build:catalog` | rewrites `shipped-names.json`, `catalog.lock.json`, `INDEX.md` and the notices in `catalog/` |
| `node scripts/build-catalog.mjs --check` | exits 1 if one of them is out of date |
| `node scripts/build-catalog.mjs --out <dir>` | writes the shipped data into an empty folder |

The lock and the manifest carry the package version, so a version bump needs a rebuild too.

## Shipped files

The npm build writes them to `dist/catalog/` and the plugin build to the plugin's `catalog/` folder:
the same bytes, which `scripts/validate-built-trees.mjs` checks for the plugin.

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

`test/catalog-*.test.mjs`. `testkit/catalog-tree.mjs` writes fixture trees, up to 800 invented items.
`test/fixtures/catalog/bad.mjs` holds a bad fixture per rule and per further condition of a rule, and
`node scripts/catalog-rules-mutation.mjs` breaks each in a copy to see its fixture notice.
