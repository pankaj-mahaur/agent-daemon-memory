# Python gates

Read when: the project is Python and you print the commit and CI setup.

Checked against the pre-commit docs, 2026-12.

## Commit gate

`.pre-commit-config.yaml`, using tools already installed in your environment (add them as development dependencies):

```text
repos:
- repo: local
  hooks:
    - {id: ruff-check, name: ruff check, entry: ruff check --fix, language: system, types: [python]}
    - {id: ruff-format, name: ruff format, entry: ruff format, language: system, types: [python]}
    - {id: typecheck, name: typecheck, entry: mypy ., language: system, types: [python], pass_filenames: false}
```

```text
pip install pre-commit
pre-commit install
```

Newer pre-commit releases call `system` `unsupported`; the old name is an alias. Keep the existing type checker if it is not mypy, and leave that hook out if there is none. Add a quick-test hook the same way only if it finishes in seconds.

Each clone needs `pre-commit install`; put it in the setup instructions.

## CI

Run `pre-commit run --all-files`, then the full tests.

## Trial

On a throwaway branch, stage a file with an unused import and commit: the commit must fail. Remove the file.
