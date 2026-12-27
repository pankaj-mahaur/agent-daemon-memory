---
name: wire
description: Use when you want to know what a repository lacks for coding agents. Checks eight setup points and returns a sheet of states, commands for you to type and their undo, changing nothing.
---

# Wire a repo for agents

## When to use

- A new or existing repository, before coding agents work in it.
- Sessions there cannot find the backlog, the records or a map of the code.
- Two agent tools read two instruction files and you want to know whether they still agree.

The result is a sheet in the chat. You decide what to type.

## Not for

- Writing or fixing the instruction file itself: that is separate work on that one file.
- Learning how an unfamiliar project works: that is a read-only study, not a setup check.
- Creating checks, CI or hooks: that is ordinary build work, outside this sheet.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | one repository, eight points |
| scope | read and list files only; no file is changed and no command is run |
| roles | none |
| gate | none |
| isolation | none |

1. **Set the paths.** Read the instruction file and the top-level folders. Where the project already keeps a point under another name or place, check that one. The paths below are defaults.
2. **Check eight points** by reading and listing files. Give each one state: `present`, `missing`, `differs` or `unknown`.

| Point | Default | What counts as present |
|---|---|---|
| Docs folder | `docs/` | the folder exists |
| Backlog file | `docs/BACKLOG.md` | one file lists the open work |
| Record layout card | `docs/RECORDS.md` | says where plans, decisions and session notes go |
| Project map | `docs/MAP.md` | names the main folders and what each holds |
| Skill packs | the tool's own list | the packs or skills the project names are listed as installed and on |
| Instruction file and mirror | `AGENTS.md`, `CLAUDE.md` | one source; the other is a link to it or says the same |
| Ignore lines | `.gitignore` | covers env files and the agent tools' scratch folders |
| Wrap-up | the session's skill and command list | a wrap-up entry can be reached from this repository |

3. **Read for traps.** A file that exists but is empty or names paths that are gone is `differs`. For the mirror, compare the two texts and list the lines that differ, leaving out the differences meant to be there, such as each tool's own name. For ignore lines, look for a nested ignore file and for an env file that is already tracked, when the listing shows it.
4. **Print the sheet.** One row per point: step, state, command, undo. A `present` row has no command. Take commands from the block below, only for `missing` rows, with the project's real paths. A `differs` or `unknown` row says what to look at and has no command.

Commands for you to type, in a POSIX shell at the repository root:

```print
mkdir docs
touch docs/BACKLOG.md
printf '%s\n' '# Records' 'Plans:' 'Decisions:' 'Session notes:' > docs/RECORDS.md
printf '%s\n' '# Map' 'Folder and what it holds:' > docs/MAP.md
ln -s AGENTS.md CLAUDE.md
printf '\n%s\n' '.env' >> .gitignore
```

Their undo, in the same order:

```print
rmdir docs
rm -i docs/BACKLOG.md
rm -i docs/RECORDS.md
rm -i docs/MAP.md
rm CLAUDE.md
```

The last command has no undo command: delete the added line in your editor. If `CLAUDE.md` is the file that exists, swap the two names in the link command and remove `AGENTS.md` to undo. For another scratch folder, repeat the ignore command with its name. To check an ignore rule afterwards:

```print
git check-ignore -v .env
```

## Stops

- An env file or other secret is tracked: report its path only, never its contents. An ignore line does not untrack it, and the secret needs replacing.
- Both instruction files exist and disagree: list the differences and let the user choose the source. Print no link command.
- You are asked to apply the sheet: that is a separate task with its own go-ahead.

## Done means

- All eight points have a state, each backed by what was read or by `unknown`.
- Every printed command targets a `missing` row and carries its undo.
- No file changed and no command ran.
- Any lesson worth keeping goes to wrap-up.

## Failure modes

- Writing over a file: the redirect with a single angle bracket replaces its contents, so those lines are printed only for a missing file.
- Marking packs or wrap-up `present` because a file mentions them. Only the tool's own list shows that they load; without it the state is `unknown`.
- On Windows the link command can fail or make a copy. Look at the result, and keep one real file that the other points to in its text if links do not work.
