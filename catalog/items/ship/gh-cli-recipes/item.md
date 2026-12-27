---
name: gh-cli-recipes
description: "Use when you need GitHub CLI commands for issues, pull request checks, failed run logs, releases or security alerts, with the traps that cost time."
---
# GitHub CLI recipes

Printed for you to run; loading this runs nothing. Check sign-in with `gh auth status`. Outside the right folder add `--repo OWNER/NAME`. Comment, label, rerun or release only when asked; releases and tags need an explicit OK.

## Issues

```text
gh issue list --search "words" --state all --limit 100
gh issue view 12 --comments
gh issue edit 12 --add-label "bug,p1"
gh issue comment 12 --body-file note.md
```

Lists stop at 30 by default, so raise `--limit` before calling one complete.

## Pull requests

```text
gh pr checks 34
gh pr view 34 --json state,mergeable,reviewDecision,headRefOid
gh pr list --search "updated:<2026-01-01" --limit 100
gh pr list --base main --state merged --search "merged:>2026-01-01" --limit 100
```

A green pull request is not a merged one: read `state`. The age that makes something stale is the project's choice, so ask.

## Failed runs

```text
gh run list --status failure --limit 10
gh run list --commit FULL_SHA
gh run list --branch BRANCH --limit 5
gh run view 123456
gh run view 123456 --log-failed
gh run rerun 123456 --failed
gh run watch 123456 --exit-status
```

- For a pull request, pass its `headRefOid` to `--commit` and take the run id from that list.
- A run's overall colour can hide jobs that are allowed to fail. Read each job.
- Without `--exit-status`, watch can exit zero for a failed run.
- A long watch can outlast a tool's time limit. Poll with `gh run view`, or run it in the background.
- Read the log before a rerun. Decide flaky or real first.
- If the default branch fails the same way, your change is not the cause.

## Releases

For a tag that already exists:

```text
gh release create v1.4.0 --verify-tag --title v1.4.0 --generate-notes
```

For a new tag, first check that the commit is pushed and is the one you mean:

```text
git log -1 --oneline FULL_SHA
git fetch origin
git branch -r --contains FULL_SHA
gh release create v1.4.0 --target FULL_SHA --title v1.4.0 --generate-notes
```

- A missing tag is created automatically, so a mistyped one publishes a new tag. `--verify-tag` stops that.
- `--target` applies only to that automatic tag; an existing tag decides the released commit.
- `--target` takes a branch or a full commit SHA, not a short one. Prefer the SHA, because a branch moves.
- Add `--prerelease` for a candidate.

## Security alerts

Always filter. A secret scanning response can contain the secret itself.

```text
gh api --paginate "repos/OWNER/NAME/dependabot/alerts?state=open" --jq ".[] | [.number, .security_advisory.severity, .dependency.package.name] | @tsv"
gh api --paginate "repos/OWNER/NAME/secret-scanning/alerts?state=open" --jq ".[] | [.number, .state, .secret_type] | @tsv"
```

An error or empty answer can mean the token lacks a scope or the feature is off. Say which before you report "no alerts".

## Shell quoting

- Use `--json` with `--jq` instead of scraping text.
- The commands above quote with double quotes, which POSIX shells, cmd and PowerShell accept as long as the program inside has no `$` or double quote.
- A jq program with inner double quotes: single-quote it in POSIX shells. In cmd, double-quote it and escape inner quotes with a backslash. Windows PowerShell 5 drops inner double quotes passed to programs, so escape them there too; PowerShell 7.3 and later normally passes them as written.
