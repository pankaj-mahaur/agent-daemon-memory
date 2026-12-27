# Go gates

Read when: the project is Go and you print the commit and CI setup.

## Commit gate

`gofmt -l` exits 0 even when it lists files, so test its output. Save as `.githooks/pre-commit` and make it executable:

```text
#!/bin/sh
set -e
files=$(git diff --cached --name-only --diff-filter=ACM -- '*.go')
if [ -n "$files" ]; then
  bad=$(gofmt -l $files)
  [ -z "$bad" ] || { echo "gofmt needed: $bad"; exit 1; }
  go vet ./...
  golangci-lint run
  go test -short ./...
fi
```

```text
git config core.hooksPath .githooks
```

That setting is per clone, so list it in the setup instructions. It also replaces any hooks in `.git/hooks`. Drop the linter line if golangci-lint is not used. The script reads the working copy, so unstaged edits are checked too.

## CI

The same format test over all files, `go vet`, the linter, then `go test ./...`.

## Trial

On a throwaway branch, stage a badly indented file: the commit must fail. Remove it.
