---
name: instruction-sync
description: "Use when two assistants read separate copies of the same rules and one is behind: an edit to carry over, different behaviour, or a removed folder still named."
---
# Instruction twin sync

Read when: you edited one of two files that different agents load as the same instructions, or the two agents behave as if they were told different things.

## First: do you need twins

One source beats two synced copies. Many agent tools read `AGENTS.md`. Claude Code can load it through a `CLAUDE.md` whose line `@AGENTS.md` imports it, with host-only notes below. A symlink also works, but not reliably on Windows. Keep two full files only when the text itself must differ inside the body.

## List the allowed differences

Keep them in one tracked file next to the check, one rule per line, mapping file A wording to file B wording:

```text
s|# AGENTS\.md|# CLAUDE.md|
s|\.agents/skills/|.claude/skills/|g
```

Write each rule as narrowly as the difference it covers. A bare rule that swaps one product name for the other everywhere also hides a sentence that wrongly names the other host.

## Compare

Translate file A into a new temporary file outside the repository, then compare:

```text
sed -f <rules file> <file A> > <temporary file>
diff <temporary file> <file B>
```

If `sed` prints an error or exits non-zero, the check did not run: stop there. Only after a clean `sed` does the status of `diff` count: 0 means in step, 1 means drift and the output shows the lines, 2 means a file could not be read. Do not join the two commands with a pipe, which reports only the status of `diff`, so a missing rules file can look like drift or even like a pass.

For a twin folder, such as a skill kept for two hosts, first compare the file lists, because a file present on one side only is the easiest drift to miss:

```text
diff -rq <folder A> <folder B>
diff -r <folder A> <folder B> | grep '^[<>]' | sort -u
```

The second command shows the raw lines. Each should be explained by a known substitution. A heading, step or flag on one side only is not translation.

## Fix a difference

1. Decide which side is right for that line. It is not always the same file, so look at which one matches the repository now.
2. Make the same edit in the other file by hand. Copying a whole file across erases the intended differences.
3. A new intended difference goes into the rules file in the same commit, or the check reports it forever and people stop reading it.
4. Run the compare again. Commit both files together.

## Size

Count after syncing, for each file the host loads:

```text
wc -l -c <file A> <file B>
```

- Claude Code advises under 200 lines per `CLAUDE.md`. Imports do not reduce the cost, since imported files load too.
- Some hosts stop adding instruction files once the combined size passes a byte limit, 32 KiB by default on at least one. Count every level that is loaded, not only the root file.

These figures were checked in vendor documentation in December 2026. Past them, move detail into linked documents and leave a pointer.

## Dead paths

Matching twins can both be wrong. List the path-like strings and test each one:

```text
grep -ohE '[A-Za-z0-9_.~-]*/[A-Za-z0-9_./-]+' <file A> <file B> | sort -u
```

Skip web addresses, placeholders and globs by eye. Resolve each remaining path from the repository root, then from the file's folder. For a missing one, find where it moved and correct both files. Look for commands that name a script too: the script must still exist under that name.

## Traps

- Running the compare before the edit. It proves the old state.
- A plain diff kept as the check. It always shows the intended lines, so real drift hides among them.
- Regenerating one file from the other on every change. Edits made directly in the generated side vanish silently.
