---
name: memory-staleness-patterns
description: "Use when an assistant follows out-of-date memory: a renamed file, an old rule, two notes that conflict. Eleven ways saved notes go stale, each with how to spot it and what to do."
---
# How saved notes go stale

Read when: you review a memory or lesson store, or are about to rely on an old note.

## Default actions

Choose one of three: update in place, mark superseded with a short tombstone naming the replacement, or ask the user. Nothing is deleted before the user has reviewed it. List every finding first and change things afterwards.

## Scope and permission

**1. One project's policy written as a universal rule** (branching, language, review rounds).
Spot it: the same topic has different answers in different projects' notes. Act: add the project to each note; keep a general rule only for what holds everywhere.

**2. An old yes still treated as live** (commit, push and the like).
Spot it: a recorded approval with no named plan, limit and end. Act: ask again. Without those it has expired, and a note alone never widens what the agent may do.

**3. A note contradicts a shared rule or skill.**
Spot it: compare them topic by topic (commits, language, extra documents, when to fan out). Act: settle which wins where. If both are the user's words, record the boundary or ask.

## Time

**4. Practice moved on** (a note describes one way of working; later records show a different one in use).
Spot it: newer records that do the opposite and worked. Act: supersede and link the newer one. If the old note requires a check, a test or an approval, ask the user first: the agent's own success is not permission to drop it.

**5. A snapshot written as permanent** (branch, commit hash, commits ahead, "not deployed yet", "no CI yet", a progress table).
Spot it: search for hashes, "next", "pending", "not yet" and counts, then check their date. Act: verify in the repository; date the value or remove it; record only what has landed.

**6. "Final" or "locked" read as forever.**
Spot it: those words plus a newer choice on the same thing. Act: read them as "do not reopen without the user"; keep the latest choice with its date.

## References and facts

**7. A pointer to a plan or document that is gone.**
Spot it: check that every path exists; temporary plan files do not last. Act: recover what is needed into the project, else mark the pointer dead.

**8. A connection detail disproved later** (an alias or shortcut that does not work on this machine).
Spot it: search all notes for the same host, alias or tool and for "does not exist". Test where it is safe. Act: rewrite the old note with the working form.

**9. A correction added beside the wrong note.**
Spot it: "correction", "was wrong", "earlier version". Act: fix the original and tombstone the duplicate so one answer remains.

## Structure

**10. The same lesson learned twice in two projects.**
Spot it: compare titles and symptoms across stores; a note loads only where it was written. Act: offer to promote it to a shared rule, then shrink each note to a pointer.

**11. Dangling links between notes** (renamed, moved or never written).
Spot it: resolve every link target. Act: fix the name or drop the link.

## Running a pass

- Check every store, not only the current project's: one project's memory gives half a picture.
- Look for leftovers too: a copy of the folder under an old path, current and superseded sections mixed in one file, reminders that asked to be removed once done.
- Treat a claim taken from a note as unverified until code or a session record confirms it.
- When three independent sources call a note stale, propose retiring it.

## Traps

- Newer does not always win. A later narrow note may only bound an earlier one: "plan big work first" and "just fix a one-line issue" both stand.
- A superseded note can still hold a general lesson. Lift it out before retiring the rest.
