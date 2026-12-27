---
name: safe-scripted-edits
description: "Use when changing files by script (bulk replace, rename, codemod), one file or many, before restoring or reverting a file from git, or on a merge conflict: copy, dry run, atomic write, assert, diff."
---

# Safe scripted edits: change files mechanically without losing one

A few accidents keep coming back. A write fails after the script has already emptied the file. A "restore" from git puts an old stub on top of live work. An escape gets decoded on the way into a file and leaves a NUL byte. A conflict gets settled by keeping one side whole. All of these have a mechanical cure, listed here.

## When to use

- A script or shell command, not an editor tool, is going to make the change: a codemod, a generated patch, a rename sweep, a bulk replace.
- A file is about to be restored, reset or checked out.
- Both sides changed a file for good reasons and the merge now conflicts.

## Not for

One or two edits by hand: use the editor tools and leave this aside.

## Steps

**Before**
1. **Take a snapshot.** Into a scratch folder outside the repository, copy each file the script will touch, plus any untracked files and folders next to them. Whatever was never committed, or never tracked, exists in one place only.
2. **Check what git really has before you lean on it.** Look at the date and size of the last committed version. If the last commit is stale, that version can be months behind.
3. **Do a dry run.** Show which files would change and how many matches each holds. Demand the expected number: where one match should be there, one; where none should be, zero.

**Writing**
4. **Use the editor tools to put content into a file, not a string inside a script.** A script language, or a tool that decodes escapes, can halve backslashes or turn an escape such as `\x00` into an actual NUL byte, after which `git diff` and grep no longer show the file.
5. **Do not truncate first and write second.** A file is empty the moment it is opened for writing, and it stays so if the following line raises. Assemble the new content in memory, **encode it before anything is opened**, write a temporary file and rename that onto the original.
6. **Hand a replace call a function as its replacement.** Then `$` sequences in the new text are not interpreted as patterns. Unless every hit is wanted, insist on a single match.
7. **Put invisible and control characters in as explicit escapes,** and verify afterwards that each one is still written as an escape, not as the raw character.
8. **Make the assertion before the write, and make it positive:** "the anchor to be replaced occurs once", rather than "the bad text is gone".

**After**
9. **Check the outcome:** the size falls in the range you expect and a structural count is what you expect (rows, exports, balanced tags).
10. **Look at the diff and its stat** before committing anything. Hundreds of lines removed from a file with none added is the accident, and the stat shows it.
11. **The index stays full when you stage a single file by name.** Ahead of a series of one-file commits, check the staged column in `git status --short`, then confirm every commit with `git show --stat`.

**Restoring**
12. **Treat `git checkout -- <file>` and `git reset --hard` as writes that destroy, not as repairs.** The first puts the staged copy (the last committed one, if nothing is staged) over your file; the second puts the last commit over every tracked file. Where the real content was never staged or committed, that is a second loss of it. Bring the file back from your snapshot or another genuine copy (a build output, a search index, the local history of an editor) and turn to git only afterwards.

**Conflicts**
13. **Decide region by region, never file by file.** Keeping one side whole discards what the other side did well. Go through the conflict blocks one at a time; where the shared branch already has the same fix, its side wins for that block.
14. **If a tool was deliberately left out, keep it out.** Calling it through a one-off runner for a quick format pass reverses a decision that was made on purpose, and rewrites files nobody in the project wanted changed.

## Stops

- The dry run does not show the count you expected (step 3): do not write until it does. Fix the script and dry-run again, or ask the user.
- Content that was never committed is in the way of `git checkout -- <file>` or `git reset --hard`: do not run either over it, restore from your snapshot (step 12).

## Done means

The assertions on the result hold, and you have read the diff and its stat before anything is committed.

## Examples

- **A script updates a status file.** It opens the file for writing, assembles a string and dies on an encoding error, leaving 0 bytes. Under step 5 the encoding happens first, then `file.tmp` is written and renamed, so the same crash leaves the old file whole.
- **"Simply check it out again."** The file that got emptied was last committed two months back, as a stub. A checkout would swap today's 12 KB of work for 600 bytes. The size check in step 2 reveals this, and the copy from step 1 is what saves you.

## Failure modes

- Running a bulk replace on the real files the very first time.
- Saying "git has it" about a file whose presence in git was never looked up.
- Trusting a substring check that a comment, or the edit itself, already satisfies.
- Patching a broken scripted edit with another script before the file has been restored.
- Picking a side in a conflict on the grounds that the file is long.
