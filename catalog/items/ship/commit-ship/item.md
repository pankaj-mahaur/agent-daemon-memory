---
name: commit-ship
description: "Use when finished work should be committed, pushed to GitHub or deployed to the server, or you ask if it is already pushed or live. Each step on its own yes, then proof."
---
# Commit and ship

Commit, push and deploy are three separate permissions. Do one, report, and wait for the next.

## When to use

- A change is finished and should become one or more commits.
- The user asks to push it, or to release it to {deploy target}.
- The user asks whether the work is committed, pushed or live.

## Not for

- Choosing branch names or a branching policy for a team.
- Recovering lost or wrongly rewritten work.
- Cutting a versioned release with notes and tags.
- The whole release path around a change: use <<item:ship-it>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | light |
| scope | the finished change in one repository |
| roles | none |
| gate | per-action |
| isolation | none |

1. Look before touching. Read the working tree state, the current branch and the last few commits. The user may already have committed or pushed from their own terminal.
2. Clean up: remove your scratch files and debug output. Plan one concern per commit.
3. Run {test command}. If the tests fail, stop and report the failure; do not commit, push or deploy. If they cannot run here, note that for the report.
4. Draft a short commit message and stop. Commit only when the user asked for a commit or the project says to commit each step. If the user says they will commit, you never do.
5. Stage files by name, never everything at once. Read the staged diff and file list for keys, tokens, env files and private host names. On a match, unstage it and tell the user.
6. Commit with hooks on. A failing hook is a finding: fix the cause and commit again.
7. Push only on a new yes. Name the remote and branch first. Check that the branch is the intended one and was cut from {default branch}. On that yes, print this line with the real remote and branch for the user to run; you do not run it. When they confirm it ran, read the state again.

```print
git push <remote> <branch>
```

8. Leave the merge to the user unless they handed it to you in words.
9. Deploy only on its own yes, with the project's deploy script, not a hand-typed copy of its steps. Check what the script uploads, so that local env files do not travel with it.
10. Prove it is live. Ask the running service for something only the new build has: a build id, a commit hash or the changed text. Bypass caches, because a cached copy of the old build also answers 200.
11. Report one sync line, filled from commands you ran just now:

```text
HEAD=<short hash> on <branch> | ahead/behind upstream 0/0 | tree clean
```

Write the real numbers. If nothing was pushed, say "not pushed".

## Stops

- No yes for this exact action: draft, show and wait. An earlier approval of a push does not cover the next one.
- The branch is shared with or owned by someone else: ask before pushing to it.
- The staged diff holds a secret: stop. If it already reached a remote, say so, because the secret has to be replaced.
- A file has edits that are not committed: do not check it out or hard reset to "restore" it, because no commit can bring those edits back. Copy the file aside first.
- The push is rejected: report it. Do not force it.

## Done means

- Every commit holds one concern, and files were staged by name.
- The sync line matches a fresh read of the repository.
- After a deploy, the live check showed the new build. Otherwise say which step did not happen.
- Surprises worth keeping were handed to wrap-up.

## Failure modes

- "Looks good" is taken as "commit it".
- The deploy is called done because the site returns 200, while a cache still serves the old build.
- A restore command wipes uncommitted work, including work that was not yours.
- Untracked files are swept into the commit or the upload.

## Project add-on

Empty by default. A project can record its commit style, who merges, the deploy script and the address that shows the build id.
