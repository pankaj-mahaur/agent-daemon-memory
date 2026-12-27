# qmd commands

Read when: the search index is qmd.

verified_on: 2026-12-24, qmd 2.9 (README and source). Check `qmd --help` on your version.

## Refresh

The user or you, one at a time. NAME is the collection.

```print
qmd collection list
qmd collection show NAME
qmd status
qmd cleanup --dry-run
qmd cleanup
qmd update
qmd embed -c NAME
qmd ls NAME
```

- `qmd update` takes every configured collection; the command line has no per-collection option. It also runs any update command a collection defines, so read the config on a shared machine.
- To add a collection with an explicit pattern, then give it a one-line summary. COLLECTION_URI is the collection's address in the tool's own scheme, in the form `qmd context add --help` shows:

```print
qmd collection add FOLDER --name NAME --mask "**/*.md"
qmd context add COLLECTION_URI "One line on what is in it"
```

- Changing the embedding model needs a forced re-embed (`qmd embed -f`).

## Repair a collection with a wrong root

`qmd collection add` refuses a name that exists, so remove and add again, only after the right root is agreed. Removal drops the collection's indexed documents and its config entry, so first copy its pattern, context line, `ignore` list and update command from the config file.

```print
qmd collection remove NAME
qmd collection add FOLDER --name NAME --mask "**/*.md"
qmd context add COLLECTION_URI "One line on what is in it"
```

Use the pattern you copied. Put the `ignore` list and any update command back in the config file, then update, embed and list:

```print
qmd update
qmd embed -c NAME
qmd ls NAME
```

## What gets left out

- `.gitignore` is not used. Exclude folders with an `ignore` list on the collection in the config file (`~/.config/qmd/index.yml` by default).
- Files under dot-named folders inside the root are skipped, and so are `node_modules`, `vendor`, `dist` and `build`. The update still reports success.
- To index a dot folder, add a second collection rooted **at** that folder, with its own pattern such as `**/SKILL.md`. Confirm with `qmd ls NAME`.

## Verify, and pick the mode

| Mode | Does | Relative cost | Use for |
|---|---|---|---|
| `qmd search` | keyword, no model | under a second | exact strings, file names, codes |
| `qmd vsearch` | vectors | seconds | a question in other words |
| `qmd query` | expansion, vectors, reranking | slowest, can be minutes on a modest machine | the best ranking |

Add `-c NAME` on a shared index. Prefer keyword search to plain grep for exact strings, since it ranks results.

A GPU memory allocation warning from the reranker can be harmless (it falls back to CPU). Judge by the results before rebuilding anything.
