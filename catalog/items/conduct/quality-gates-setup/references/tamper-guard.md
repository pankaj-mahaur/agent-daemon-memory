# Guarding the check configs

Read when: lint, format or type-check settings must not be loosened to get a pass.

## Rule

Config files for the linter, formatter, type checker, hooks and CI change only when the user asks for it. A diff that turns a rule off, adds an ignore comment or excludes a folder is reviewed by a person, with the reason.

## Mechanical options

- A pre-edit hook that refuses edits to the listed config paths. It does not see edits made through the shell.
- An end-of-work check that shows changes to those paths, so the shell route is caught too:

```text
git status --porcelain -- .husky .githooks .github .pre-commit-config.yaml .prettierrc package.json
git diff --name-only main -- .husky .githooks .github .pre-commit-config.yaml .prettierrc package.json
```

The first line shows uncommitted changes only. The second also shows committed ones: Replace `main` with the starting commit or the base branch. In `package.json`, review the lint-staged and scripts parts.

Put your own linter and type-checker config names in both lists. New ignore comments live in source files, so search the diff for them as well.

## Trial

On a throwaway branch, change one config line and confirm it is reported. Restore it.
