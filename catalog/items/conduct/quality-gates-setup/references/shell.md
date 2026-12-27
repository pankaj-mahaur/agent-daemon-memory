# Shell gates

Read when: the repository has shell scripts to check.

## Commit gate

Add to the existing commit hook (keep one header), or save as `.githooks/pre-commit`, make it executable and run `git config core.hooksPath .githooks` (per clone):

```text
#!/bin/sh
set -e
files=$(git diff --cached --name-only --diff-filter=ACM -- '*.sh')
if [ -n "$files" ]; then
  shellcheck $files
  shfmt -d $files
fi
```

`shfmt -d` prints a diff and fails when a file is not formatted. Scripts without the `.sh` ending need adding by name. File names with spaces break this list; rename them or pass them null-separated.

## CI

Run both tools on all tracked scripts.

## Trial

On a throwaway branch, stage a script with an unquoted variable in a command: shellcheck must reject it. Remove the file.
