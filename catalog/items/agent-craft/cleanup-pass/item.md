---
name: cleanup-pass
description: "Use when freshly generated code runs and needs a cleanup before commit: strip junk, debug leftovers, useless tests and needless defensive layers, in a new context."
---
# Cleanup pass

A first working version usually carries leftovers. Take them out as a job of its own, once the behaviour is right, so that caution about tidiness does not shape the build.

## Steps

1. Save a copy of the change before removing anything, new untracked files included, for example as a patch file outside the repository. The work is not committed yet, so this copy is what a wrong removal is restored from. Check that the new files are in it.
2. Run the tests and note which pass.
3. Hand the change to a reader who did not write it, such as a fresh subagent. Name the commit where the work started.
4. For each suspect line or test, ask what would be noticed if it were gone. Remove it only when you can answer "nothing" and say why.
5. Run the tests again. On a new failure, restore that piece from the copy.
6. List what was removed and why, so that a person can object.

## Where leftovers hide

- Output added to watch the code while writing it, and code switched off in comments.
- Guards against cases the surrounding code already rules out. Guards on anything read from outside the program stay.
- Tests whose failure would say nothing about your program.
- Helpers, options or files that nothing ends up using.

## Limit

This pass only takes away. Renaming, reshaping and new behaviour are separate work. A shorter change that does less, or is checked less, is a loss.
