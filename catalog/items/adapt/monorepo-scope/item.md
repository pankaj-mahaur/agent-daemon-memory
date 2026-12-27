---
name: monorepo-scope
description: "Use when a repository holds several packages and you must decide which instructions, rules, skills and profiles belong at the root and which in one package, and which of them actually load."
---
# Monorepo scope

One profile per package, one shared layer at the root. Host behaviour below was read in the official docs on 2026-12-25; check it again if files do not load as described.

## The split

| Put at the root | Put in the package |
|---|---|
| how to install and how packages relate | how to build, test and run this package |
| commit, review and release conventions | its framework rules and traps |
| safety rules that hold everywhere | protected or generated paths inside it |
| a table: package path, what it is, its check command | its profile: stacks, size, risk signals, checks |
| skills used by two or more packages | skills only this package needs |

Test for a line: would it be wrong or useless while editing another package? Then it goes down. Never keep the same rule in both places; the copies drift.

A safety rule stays at the root even if only one package triggered it, when breaking it from elsewhere is possible.

## Profile per package

Give each package its own profile. A single profile for the repository averages the stacks and proposes tools that fit none of them. Choose items per package, then lift a rule or a kit pick to the root only when every package chose it. Skills follow the table instead: keep one shared copy at the root once a second package uses it.

## How the files load (Claude Code)

- `CLAUDE.md` and `CLAUDE.local.md` in the start directory and above load at launch.
- Those in subdirectories load only once a file there is read, written or edited.
- Files are joined, not replaced. A package file cannot cancel a root line, so a root rule with an exception must name the exception.
- Aim for under 200 lines per file. Imports organize text but do not reduce what is loaded.
- `claudeMdExcludes` in settings skips other teams' files.
- A file under `.claude/rules/` with `paths` loads when a matching file is opened. A change made by a shell command such as `sed -i` does not load it.
- Package skills in `<package>/.claude/skills/` appear only after work on a file there, when you started at the root. Start in the package, or add its directory, to have them from the beginning.

## AGENTS.md

The format's own rule is that the file nearest the edited file wins. Claude Code differs. By default it reads `AGENTS.md` only when the start directory and those above hold no `CLAUDE.md`, `.claude/CLAUDE.md` or `CLAUDE.local.md`. It reads a package's `AGENTS.md` only if that folder has none of the three. Reading it directly needs v2.1.277 or later; older versions need the import below.

The costly trap follows: a team using several tools writes package `AGENTS.md` files, adds one root `CLAUDE.md`, and the package files silently stop loading. One person's uncommitted `CLAUDE.local.md` at the root does the same on their machine. Keep one source: have the `CLAUDE.md` beside each `AGENTS.md` import it with `@AGENTS.md`.

## Check it

1. Start a session at the root and open one file in a package.
2. Ask which instruction files are loaded, or use the host's memory view.
3. Repeat from inside the package. Both should show the root layer and that package's layer, and no sibling's.
