---
name: rollback-release
description: "Use when a deploy broke production and you want to go back to the last working version. Saves evidence, takes the bad build out, restores what ran before, verifies and lists what was not undone."
argument-hint: "[what broke]"
---
# Roll back a release

Restore service first, diagnose second, and say plainly what a rollback did not undo.

## When to use

- A new release throws errors or a key path is broken.
- "Undo the last deploy."

## Not for

- A wrong commit that never shipped. Fix it in Git.
- Watching a release that has not shown trouble: use post-deploy-watch.
- Practicing a data restore from backup.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| scope | one release |
| roles | none |
| gate | per-action |
| isolation | none |

Inputs: the project's deploy facts (where it runs, how it is deployed, the commands), the previous release id and how a version is recognized. Without deploy facts, ask; do not guess a production command. Every command is printed and runs only with the user's go.

1. Check the trigger: what is the symptom, when did it start, what release is live. If the errors began before the release, or an outside service is down, a rollback will not help.
2. Save evidence, a few minutes at most: live version id, logs from the bad period (copied out, since a restart or new container may drop them), one failing request and response, resource use, migration state.
3. Pick the target: the last release known good, named exactly, and confirm it still exists. Ask whether the old code runs on the current database. Added tables or optional columns: yes. A dropped, renamed or retyped column, or newly required data: no, so fix forward or restore. Ask too whether it can read the queued jobs, cached data and settings the new release wrote. If not, pausing those consumers or purging those keys is part of the rollback.
4. If rolling back writes anything, back up the current state. Then change one thing at a time, using the section for your target type in [target types](references/target-types.md).
5. Purge only the cache keys, cached data in the new format and edge paths that hold the bad release. Flushing everything causes a load spike.
6. Verify as after a release: the old version marker answers on the live URL past the edge cache, status and size match, the broken path works, logs stay clean for a few minutes. Still failing: the release was probably not the cause.
7. Go through what was not undone, and report each line:
   - files the bad release added: list them, then remove by name after checking;
   - migrations stay applied: decide on backfill, a reverse migration or a restore;
   - data written by the bad code: find it by time window and repair it deliberately;
   - queued jobs in the new format: drain them or keep a consumer for them;
   - emails, payments and webhooks already sent: list and follow up;
   - settings, secrets, proxy rules and scheduled jobs that changed: restore by hand;
   - browsers and apps still holding new assets.
8. Choose: fix forward when rollback is unsafe or the fix is small and certain. Otherwise keep the rollback and revert the change in source, or the next deploy brings it back. Reverting a merge needs `-m 1`, and merging that branch again needs the revert reverted.
9. Record what shipped, what broke, how it was undone, what is left and which check would have caught it.

## Stops

- No known-good release exists.
- The old code cannot run on the current schema: put the choice to the user.
- A restore would overwrite newer data.
- Each command that changes the live system waits for its own go.

## Done means

- Evidence was saved before anything changed.
- The live URL shows the old version and the broken path works.
- The "not undone" list is in the report.
- The missing check was offered at wrap-up.

## Failure modes

- Debugging on the live system while users fail.
- Assuming the rollback also reverted schema and data.
- Hand fixes on the server, so source and server drift apart.
- A cached response making the rollback look done, or look failed.
- Several instances serving mixed versions during the switch.
