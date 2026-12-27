---
name: doc-map
description: "Use when docs go stale, or to chart which markdown file covers which topic and code, and which docs a change touches. Gives the table and how to apply it."
---
# Doc map

One row per document: what it describes, which tracked paths it depends on, and which facts it states. A change then leads to its documents without relying on memory.

## Fill in

Look first for an existing map, at the path in the record layout card or else `docs/doc-map.md`. If there is one, propose row changes; if not, show the new table and let the user save it there.

Find the doc set: readmes, the docs folder, instruction files and their twins, deploy guides, decision records, plans, indexes. Scan each for paths, commands, symbols, env var names, config keys and version numbers. Propose a row per doc; the user confirms or edits each.

- {text in first} and {text in second}: each allowed difference between twin instruction files.
- {doc}: path, listed once. No rows for documents that do not exist.
- {describes}: a few words.
- {anchors}: tracked paths or globs, checked against version control (without it, the file exists). In a monorepo, one map at the root with package-prefixed paths. No clear anchor: write "unanchored", do not guess.
- {fact ids}: short names for facts the doc states, such as port or max-upload. Name the fact, do not copy its value; never store an age, count or branch position here.
- {review cadence or none}.

Keep it at 200 lines at most.

## Skeleton

```markdown
| Doc | Describes | Anchors | Facts | Review |
|---|---|---|---|---|
| {doc} | {describes} | {anchors} | {fact ids} | {review cadence or none} |

Twin instruction files may differ only here:

| In first file | In second file |
|---|---|
| {text in first} | {text in second} |
```

## Using it after a change

1. List the changed paths, names and values.
2. Take the rows whose anchors match, then also run a text search for each old value: the map and any search index can lag. Use the union.
3. Before editing, list file, line, stale statement and correct statement. Then edit in place.
4. Search for the old value again. Only history files and notes marked superseded may still hold it.

Stale pages: correct a changed fact; mark a wholly outdated page that others still link as superseded, with date and pointer; merge two that say the same and link; delete only on the user's explicit yes. Check what still depends on a retired part.

A new, moved or removed document changes this table and any index in the same change; a removed one leaves a row saying where it went. For generated pages, fix the source and rebuild.
