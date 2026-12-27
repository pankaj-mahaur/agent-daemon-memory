# Catalog

A library of reviewed skills, workflows, presets, agents, templates, learnings, rules and
references. It is data, not code: nothing here is run.

| Path | What it is |
|---|---|
| `items/<category>/<id>/` | one item: `meta.json`, `item.md`, optional `references/*.md`, `evals/trigger.json` |
| `bundles/<id>.json` | an install set: ordered member ids |
| `taxonomy.json`, `vocab.json` | the shelves, categories, subs and every allowed tag |
| `synonyms.json`, `detect-rules.json` | search synonyms (`pairs`, `near`) and detection rows |
| `renames.json` | append-only: what an old id became |
| `planned.json` | items left for a later release that others already point to: id and title |
| `eval-exempt.json` | the few items that ship although they miss their share of the trigger cases: id and reason |
| `licenses/<SPDX>.txt` | the text of each licence an item's source uses |
| `shipped-names.json`, `catalog.lock.json`, `INDEX.md`, `THIRD_PARTY_NOTICES.md` | generated; do not edit |

After a change, run `npm run build:catalog` and commit the generated files with it.

See [SCOPE.md](SCOPE.md) for what belongs here, and [docs/catalog.md](../docs/catalog.md) for how it
is built.
