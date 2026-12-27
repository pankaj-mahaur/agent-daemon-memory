---
name: git-hooks-starter
description: "Use when a repository needs first local git hooks: small shell scripts that Git runs on your machine at commit and push to stop secrets and errors."
---
# Git hooks starter

Three small hooks, printed for you to install. Hooks can be skipped and are local to one clone, so CI must repeat the checks. When one fails, fix the cause.

## Fill in

- {test command}: the fast test run, under about a minute
- {format check}: your formatter in check mode, taking file names
- {source types}: the file extensions your formatter handles, joined by `|`, such as `js|ts|css`
- {commit types}: allowed types joined by `|`, such as `feat|fix|docs|test|refactor|chore`
- {header length}: longest first line, usually 72

First look at what exists: `git config core.hooksPath`, the hooks folder and any hook manager config. Add to it, because setting a new hooks path turns off the whole default folder. Plain setup: put the files in a tracked folder such as `.githooks`, make them executable, keep LF line endings, and have each clone run `git config core.hooksPath .githooks`. With a manager, keep one entry per hook and run its install step:

- Husky: save each body as a file named after the hook in `.husky/`.
- Lefthook: keep the scripts in a tracked folder and call each from `lefthook.yml` with `run: sh .githooks/pre-commit` and so on; for `commit-msg` add `{1}`, the message file.
- pre-commit (the Python framework): one `repo: local` entry per script, with `entry: sh .githooks/pre-commit` and so on, `language: unsupported` (`system` in older releases), `stages` naming that hook and `always_run: true`; set `pass_filenames: false` except for `commit-msg`. Install each type: `pre-commit install --hook-type pre-commit --hook-type commit-msg --hook-type pre-push`.

## Skeleton

`pre-commit` scans the staged changes for secrets and debug leftovers, and names a file without printing the matched value. The format check reads the working copy of the staged files of your source types, so stage your latest edits first.

```text
#!/bin/sh
fail() if :; then echo "pre-commit: $1. Fix the cause." >&2; exit 1; fi
files=$(git -c core.quotePath=off diff --cached --no-renames --name-only --diff-filter=ACMT) ||
  fail "cannot list staged files"
IFS='
'
set -f
printf '%s\n' "$files" | grep -q '^"' && fail "rename the file with an unusual name"
printf '%s\n' "$files" | grep -E '(^|/)\.env($|\.)' | grep -vE '(example|sample)$' && fail "env file staged"
c="[^\"']"; four="$c$c$c$c"
long="$four$four$four"
pattern='BEGIN [A-Z ]*PRIVATE KEY|AKIA[0-9A-Z][0-9A-Z][0-9A-Z][0-9A-Z]+'
an='[A-Za-z0-9]'
pattern="$pattern|gh[pousr]_$an$an$an$an+"
pattern="$pattern|(password|secret|token)[\"']? *[:=] *[\"']$long"
for f in $files; do
  diff=$(git --literal-pathspecs diff --cached --no-renames --no-color --no-ext-diff --text -U0 -- "$f") ||
    fail "cannot read $f"
  added=$(printf '%s\n' "$diff" | sed -n '/^@@/,$p' | grep '^+') || :
  printf '%s\n' "$added" | grep -qiE -e "$pattern" && fail "possible secret in $f"
  printf '%s\n' "$added" | grep -qE 'debugger[;]|console\.log\(|\.only\(' &&
    fail "debug leftover in $f"
done
src=$(printf '%s\n' "$files" | grep -E '\.({source types})$') || :
[ -z "$src" ] || {format check} $src || fail "formatting"
```

`commit-msg` receives the message file as its first argument.

```text
#!/bin/sh
line=$(head -n 1 "$1")
case "$line" in "Merge "*|"Revert "*|"fixup! "*|"squash! "*) exit 0 ;; esac
if [ "$(printf %s "$line" | wc -c)" -le {header length} ] &&
   printf '%s\n' "$line" | grep -qE '^({commit types})(\([^)]+\))?!?: .+'; then
  exit 0
fi
# for example: fix(api): reject empty id
echo "commit-msg: use type(scope): subject" >&2
exit 1
```

`pre-push` runs the quick tests. It gets the pushed refs on standard input, so do not assume a branch name.

```text
#!/bin/sh
if ! {test command}; then
  echo "pre-push: tests failed. Fix the cause." >&2
  exit 1
fi
```

A file name with a quote, backslash or control character stops the commit instead of passing unscanned. Make each hook fail once on a throwaway branch: stage a made-up quoted value of 12 or more characters assigned to `password`, write the header `update`, break one test. Confirm the message and that nothing went through, undo, then confirm a clean commit passes. A missing tool must fail, not pass. A real secret already committed has to be rotated.
