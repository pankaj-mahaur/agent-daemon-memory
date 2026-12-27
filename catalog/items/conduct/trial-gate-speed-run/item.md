---
name: trial-gate-speed-run
description: "Use when asked to just build something quickly and see it: a separate worktree, keep criteria set first, a ledger of what was left out, then keep or remove."
argument-hint: "[what to build and try]"
---
# Trial gate speed run

Build fast, keep only what survives being looked at. The person asking sees it running and says keep or remove. Speed changes the order of work, not what counts as done, and nothing is dropped silently.

## When to use

- "Just build it, I want to see it" on a change whose worth is judged by using it.
- Parallel or non-stop work where the request also demands production quality.

## Not for

- A throwaway experiment to answer a design question: that is prototyping, and the code is not meant to stay.
- Changes that cannot be taken back, such as data migrations, payments, messages to real users or a release. Those need a plan first.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | one change |
| scope | task |
| roles | none |
| gate | plan, review, per-action |
| isolation | workspace |

1. Write three lines and show them: what will be visible, what would make it a keep, and what is left out for now. Wait for a yes to build.
2. Always build in a separate worktree on a new branch, never in the main tree. Note the starting commit. Uncommitted work in the main tree, yours or another's, is not in the worktree and stays where it is; say so if the trial needs it.
3. Ask about edge cases once, now: empty input, failure of the slowest dependency, a second run of the same action. Each gets handled or gets a ledger line.
4. Build the thinnest path a person can actually use. Run parts in parallel only when they touch different files.
5. Run the existing tests and build. A speed run does not skip or loosen them.
6. Show it running, with how to try it and the ledger. Ask "keep or remove?"
7. Keep: finish what the keep criteria need, then review the diff like any other change, new files included. Commit or merge only on the person's word.
8. Remove: list the trial worktree's status, untracked and ignored files included, and any commits on its branch. Say what will be lost and wait for a yes. Then remove that worktree and that branch only. Never reset or clean the main tree.

   ```text
   git -C <trial-worktree> status --short --untracked-files=all --ignored
   git -C <trial-worktree> log --oneline <starting-commit>..HEAD
   ```

   Do not patch a failed run; write one line on why it failed and start again from a new worktree if it is still wanted.

The ledger lives where the project keeps open work, or in one file outside the trial worktree, so that a removal keeps it. One line per item:

```text
<deferred item> | why it waited | what would bring it back
```

## Stops

- Step 6 ends the turn. No reply is not a keep.
- The same fix has failed twice: stop patching and offer removal.
- The work turns out to need an irreversible step: stop and plan it separately.

## Done means

- The person said keep or remove, after seeing it run.
- Every item left out has a ledger line.
- After a remove, the trial worktree and branch are gone and the main tree was not touched.
- Any lesson worth keeping was offered at wrap-up.

## Failure modes

- "Verify later" turns into never: an untested part goes in the ledger as untested, not as done.
- The demo works only on the path you tried, and the keep is given on that.
- Sunk effort argues for keeping. The keep criteria from step 1 decide, not the hours.
