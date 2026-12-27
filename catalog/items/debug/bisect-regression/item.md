---
name: bisect-regression
description: "Use when you need to know which commit broke it: it worked on an earlier version or release and fails on the new one. Runs git bisect in a throwaway worktree; your working copy stays untouched."
argument-hint: "[known good commit] [check command]"
---
# Bisect a regression

One pass or fail command, one known good commit, one disposable worktree.

## When to use

- It worked last week or on the last release and fails now.
- Someone asks which commit introduced a behaviour.

## Not for

- A failure that happens only sometimes; make it reliable first. For a request that works only some of the time, see <<item:diagnose-intermittent-failure>>.
- A fault with no version known to work.
- Explaining why the code is wrong. This finds where.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | about 7 runs per 100 commits, 10 per 1000 |
| scope | history between good and bad |
| roles | none |
| gate | ask before anything if the tree is dirty |
| isolation | detached worktree outside the repo |

1. Write the check as one script outside the repository, so old checkouts cannot change it. Base it on the symptom, not on any error. It may call {test command} for one selected test. Its exit code is the verdict:

| Exit | Meaning to git bisect run |
|---|---|
| 0 | good |
| 1 to 127, except 125 | bad |
| 125 | cannot test this commit, skip it |
| 128 or higher | abort the search |

   The expensive trap: an old commit that fails to build, or a missing tool (127), counts as "bad" and points at an innocent commit. Make the script check its tools and exit 125 when the build fails.

   The check will run in a new worktree with no untracked files. So the script installs dependencies and builds, reinstalls when the lock file changes and clears stale build output. Old code and old migrations can write to whatever they reach: point the check at disposable or test databases and services only, never live ones. Copy in local config only if needed, with every live address and credential in it replaced by a test one, and never put anything secret into a tracked file.
2. Record the user's branch and status. If the tree is dirty, ask before doing anything else. Uncommitted changes are not in history: if the fault lives only there, say so and stop.
3. Create the worktree and confirm both ends by running the check there: it must pass at the good commit and fail at the bad one. The commands below change only the new worktree and bisect state.

```text
git worktree add --detach <path-outside-repo> <bad-commit>
cd <path-outside-repo>
git checkout <good-commit>
<absolute-path-to-check>
git checkout <bad-commit>
<absolute-path-to-check>
```

4. Run the search from inside the new worktree. Total time is roughly the run count times one check.

```text
cd <path-outside-repo>
git bisect start <bad-commit> <good-commit>
git bisect run <absolute-path-to-check>
git bisect log
```

5. Verify: the check fails at the named commit and passes at its parent. If skips leave several candidates, report all of them.
6. If the result is a merge or a huge squash, say so and narrow inside it. Restarting with the first-parent option finds which merge brought the fault in.
7. Save the log if it may be needed, then clean up from inside the worktree. Look at any leftover files before removing; do not force it blindly.

```text
git bisect reset
cd <repo>
git worktree remove <path-outside-repo>
```

8. Confirm the user's branch and status match step 2. Report the commit id and message, check output there and at the parent, and how many commits were skipped. Then read that commit's diff, say how it causes the fault and propose a fix or a revert; apply one only if asked.

## Stops

- The check does not pass at good and fail at bad: the check or the assumption is wrong.
- It fails at the supposed good commit too: look outside this history (data, services, time, installed versions).
- Verdicts change between identical runs: stabilise the check, or run it several times and call it bad if any run shows the symptom.

## Done means

- The first bad commit, or the candidate set, is verified against its parent.
- The worktree is gone and the user's checkout is unchanged.
- Nothing was pushed or rewritten.
- Offer any lesson about the check or build at wrap-up.

## Failure modes

- A flaky verdict sends the search into the wrong half and it still ends on a confident answer.
- Skipped commits left out of the report.
