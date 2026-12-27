---
name: strangler-migration
description: "Use when a live system, site or legacy app must be rebuilt or re-platformed without taking it offline. Moves one section at a time behind a facade, with a toggle back and removal of the old path."
argument-hint: "[part to replace]"
---
# Strangler migration

Old and new run side by side. Traffic moves one slice at a time and can move back.

## When to use

- A live part must be rewritten or re-platformed and cannot stop.
- A rewrite is planned as one large switch.
- A site is to be rebuilt section by section.

## Not for

- Deciding the shape of the new code: use <<item:ports-and-adapters>>.
- A change small enough to ship and revert in one release.
- Applying one mechanical edit across many files.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | loop |
| size | one vertical slice per round |
| scope | the part being replaced |
| roles | none |
| gate | ask before each switch of live traffic and before each deletion of an old path |
| stop.check | the slice list: all moved, slice limit or no progress |
| caps | 5 slices per run; perRun 0 |
| cost-line | 0 |
| stagnation | 2 comparison rounds with the same unexplained differences |
| isolation | a toggle or one revertible change per slice |

1. Find every way into the old part: routes, jobs, scripts, other services, direct database readers, reports. Check access logs over at least one full business cycle; the forgotten monthly job is what breaks.
2. Put a facade in front so all callers go through one place. It forwards to the old code and changes nothing. Ship it alone.
3. Give the new code its own directory and leave the old area unedited. Add a test or import rule that fails when new code imports from the old. On a scratch copy, seed one such import, see it fail, then remove it. Whatever the new side needs from the old goes through an adapter.
4. Pick the first slice: thin, end to end, low risk, real traffic.
5. Record what the old slice does now with tests at the facade, including errors and odd inputs. Copy bugs that callers rely on, or agree the change with them first.
6. Decide who owns each piece of data. One writer at a time. If both sides need it, one writes and the other follows by sync. Writing both from the application drifts on the first partial failure.
7. Build the new slice with one handler per path and a way back, tried before the switch. Either a runtime toggle that defaults to old and flips without a deploy, or, for a site page, one revertible change that adds the new page, deletes the old file and adds its redirects.
8. Compare: send copies of reads to the new path and log differences. Do not shadow anything that charges, sends or writes unless the new side is stubbed. Move on only when no difference is left unexplained.
9. Switch. With a toggle, reads can move by percentage. Writes move by whole owner (account, region or record set) or all at once, and the sync direction flips in the same switch, so each record keeps one writer. Watch errors, latency and one business figure. On a bad sign go back first and investigate after.
10. After one full business cycle, list what is to be deleted: what is left of the old path, its toggle, its sync and its data access code. Check the logs at that point: a caller still on the old path means it stays. Show the list and the log result, wait for a yes, then delete only what is listed. Stored data is not part of this step. A page replaced in one change is already deleted; keep that change revertible until then. Repeat from step 4.

Rolling back code does not roll back data. Before switching writes, show on a copy how rows written by the new side reach the old one.

## Stops

- A caller cannot be routed through the facade: resolve that first.
- There is no way back for data written by the new side: do not switch writes.
- The next switch affects live traffic: ask first.
- The logs still show a caller on the old path, or there is no yes to the deletion list: delete nothing and report it.
- 5 slices are done in this run, or 2 comparison rounds show the same unexplained differences: report where it stands.

## Done means

- All callers reach the new code and the logs show none on the old.
- The boundary check passes and was seen to fail on a seeded import.
- Old code, toggles and sync are gone.
- The result is labelled: converged (all moved and old path removed), capped (slice limit) or stalled (differences remain). A capped run is not finished; say so.
- A lesson worth keeping was offered at wrap-up.

## Failure modes

- It stalls half done, and two systems are maintained for good. Set a removal date per slice.
- Slices are layers, such as all the data access first, so nothing can be switched.
- New features land in the old part during the move.
