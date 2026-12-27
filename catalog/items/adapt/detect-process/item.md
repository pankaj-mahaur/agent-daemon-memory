---
name: detect-process
description: "Use when you need to know if you may push to the main branch or need a pull request, who approves, or whether merging deploys to production. Reads the project's branch, CI and release rules."
---
# Detect the delivery process

Read the process from the project; do not bring your own. A branch rule that is right in one repository can break another, and where merging deploys, a merge is a release.

## Order of authority

1. What the person said in this session.
2. The project's written rules: agent instruction files, contributing guide, release notes.
3. What the host enforces: protected branches, required checks, hooks.
4. What history shows people doing.

When two disagree, report both. History shows habit, not permission.

## Where to look

| Question | Evidence to read |
|---|---|
| Which branch does work start from and merge into | Written rules; the remote default branch; bases of recent merged pull requests |
| Direct commits or pull requests | `git log --merges`, commit subjects with request numbers, protection settings |
| Who merges | Author and merger of recent merged requests |
| Commit style | The last 20 subjects; any commit-message hook |
| What runs before commit or push | Hook folders and hook manager config |
| What CI runs, and on which events | Workflow or pipeline files: triggers, path filters, jobs |
| What deploys, and when | Deploy jobs, their branch conditions, host settings outside the repository |
| How releases and versions work | `git tag --sort=-creatordate`, `gh release list`, the release workflow or script |
| Changelog and its style | The changelog file and its recent entries, or release notes on the host |
| Pull request template | The host's template folder (on GitHub `.github/`), the root or `docs/` |
| What must never be staged | Ignore files, written rules |

Read-only commands, on GitHub:

```text
git log --oneline -20
git log --merges --oneline -10
gh pr list --state merged --limit 20 --json number,baseRefName,author,mergedBy
gh api repos/{owner}/{repo}/rules/branches/<branch>
gh api repos/{owner}/{repo}/branches/<branch>/protection
```

Finding no CI at all is a result: report it.

The last two cover different mechanisms (rulesets and classic protection). An error from the second can mean no protection or no access, so it is "unknown", not "unprotected". Some hosts deploy from their own dashboard with no file in the repository; no deploy job is not proof of no auto-deploy.

## Record the permissions

Write four fields and the evidence for each. Anything without evidence is `ask`.

| Field | Values | Note |
|---|---|---|
| `can_commit` | yes, ask | A standing yes covers only the task or branch it named |
| `can_push` | yes, ask, person only | An earlier yes does not carry to the next push |
| `can_merge` | yes, ask, person only | Suggest which branch and why; leave the merge to its owner |
| `can_deploy` | yes, ask, person only | If a push or merge to a branch triggers a deploy, `can_push` or `can_merge` for that branch is no looser than this |

Approving the code is not approval to commit it, and a commit approval is not a push approval. A person may also commit or push from their own terminal, so read the current state before acting on what you remember.

## Confirm CI after a push

A push is finished when the checks for that commit are green. Use the full SHA from `git rev-parse HEAD`; a short one can return an empty list.

```text
gh run list --commit <full-sha> --limit 50
gh run watch <run-id> --exit-status
gh run view <run-id> --log-failed
gh api repos/{owner}/{repo}/commits/<full-sha>/check-runs
gh api repos/{owner}/{repo}/commits/<full-sha>/status
```

Watch every run listed for the commit, not only one. `gh run` shows GitHub Actions only, so read the check runs and statuses too for external checks.

On GitLab use `glab ci list` to find the pipeline and `glab ci trace <job-id>` for a job log.

- An empty list means the checks have not started, do not apply to this change or are reported elsewhere. It is not a pass.
- Open the step that failed; a job title misleads. A "typecheck and build" job that dies in seconds probably stopped before compiling anything.
- A secret that was never set keeps the job red on each push. Report it as a settings task, since code changes cannot cure it.
- If you cannot read CI (not signed in, no access), say "CI not verified". The failing job may be unknown, so run the project's check commands locally: build, lint and test steps only. Read what each one runs, and leave out anything that writes outside the working copy, such as a deploy, a publish or a data reset. Call that a local result.

## Why local green can still fail in CI

| Cause | Check |
|---|---|
| Incremental build cache skipped work, for example TypeScript `tsconfig.tsbuildinfo` | Run without the cache |
| Import case differs from the file name; a case-insensitive disk accepts it, a Linux runner does not | Compare the import with the tracked file name |
| A file exists locally but is untracked or ignored | `git status --ignored` |
| Different runtime or tool version | Read the version CI installs |

## Report

Give base and target branch, the route to merge, the four fields, what deploys and what stayed unknown. Say whether work is local, committed or pushed, and whether CI ran on that exact commit.
