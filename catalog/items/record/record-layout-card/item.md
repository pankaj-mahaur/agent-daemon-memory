---
name: record-layout-card
description: "Use when nobody has written where session notes, handoffs, status, decisions, changelog or backlog files should be saved. A short card: folder path, committed or kept private, who writes, who reads."
---
# Record layout card

A card of at most ten rows that says where each record goes. Anything that writes a record reads the card first instead of assuming a layout. Look for it at `docs/record-layout.md` or in a section of the instruction file; a new one defaults to that path, with one pointer line proposed for the instruction file.

## Fill in

Look before you fill: list the folders and record files that already exist, and read the instruction file for stated places. Keep what is there. A new folder made because nobody looked for the old one is the costliest mistake here.

- One row per record. Drop the backlog row unless a file is named.
- {folder}: where the session log files sit.
- {path}: from the project root. A place outside the project gets a general name, not a home folder path. After each, write "exists" (you listed it) or "new on first use".
- {tracked or private}: private means kept out of version control. Without version control, write shared or private. For each private path inside the project, check that version control really ignores it; if not, propose the ignore line.
- {writer} and {reader}: a role or a tool.

Defaults for an empty cell: session log in a private project data folder, one file per month; handoffs private; decisions in `docs/decisions/`, tracked; doc map at `docs/doc-map.md`, tracked; changelog `CHANGELOG.md`, tracked. The handoff has no default path: ask for it.

If a card already exists, show the change line by line before replacing anything. Show the filled card; the user saves it.

## Skeleton

```markdown
| Record | Path or pattern | Tracked or private | Written by | Read by |
|---|---|---|---|---|
| Instruction file | {path} | {tracked or private} | {writer} | {reader} |
| Session log | {folder}/YYYY-MM.md | {tracked or private} | {writer} | {reader} |
| Handoff | {path} | {tracked or private} | {writer} | {reader} |
| Status one-pager | {path} | {tracked or private} | {writer} | {reader} |
| Changelog | {path} | {tracked or private} | {writer} | {reader} |
| Backlog | {path} | {tracked or private} | {writer} | {reader} |
| Decisions folder | {path} | {tracked or private} | {writer} | {reader} |
| Doc map | {path} | {tracked or private} | {writer} | {reader} |
| Archive folder | {path} | {tracked or private} | {writer} | {reader} |

Dates come from the system clock command, never from a file name.
```

Rules that go with the card:

- A trivial change gets no entry. A significant task gets the log. Status changes only when the state does; the changelog only for notable changes.
- A decision or a lasting fact goes to its own place, not only to the daily log, which goes stale.
- Before reporting a record as unreachable, list its folder: the path written in the card may be wrong.
- If a record cannot be written, say so and put the whole entry in your reply for the user to save.
- After moving a folder, search the project, templates and scripts included, for the old path.
- Record what landed, not a branch tip or a commits-ahead count. No secrets or personal details.
- Saving into a tracked folder is not a commit; that still needs the user's yes.
