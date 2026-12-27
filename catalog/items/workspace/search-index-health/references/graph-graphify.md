# graphify commands

Read when: the graph is built with graphify.

verified_on: 2026-12-24, graphify 0.9 (README and CLI help). The package name is `graphifyy`. Keep one installed version per project.

## Refresh

```print
graphify update .
graphify check-update .
```

- `update` re-extracts code and the structure of markdown files (headings, links) without a model.
- `check-update` only reports whether a semantic pass is pending. It refreshes nothing.
- The semantic pass is only for meaning-level extraction of changed documents. It runs from the assistant and is billed as model use:

```print
/graphify ./docs --update
```

- After a run without the semantic pass, say that the semantic layer is older.
- Exclusions go in `.graphifyignore`; `.gitignore` is honoured too.
- Keep community names stable between runs by matching communities on their member nodes. Keep a single viewer file.
- Read the graph report to see how much is semantically covered.

## Verify

```print
graphify query "a question you know the notes answer"
graphify explain "a node you know"
graphify path "first node" "second node"
```

## Windows

- A console encoding error when a query prints symbols: set the environment variable `PYTHONIOENCODING` to `utf-8` once per shell.
- `python3` may be a store stub that only prints an install notice. Use `python`.
