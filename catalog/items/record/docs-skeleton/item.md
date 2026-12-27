---
name: docs-skeleton
description: "Use when a docs folder is loose files and needs a front page. An index by document type with homes for decisions, postmortems, retired pages and the code-to-doc map."
---
# Docs index skeleton

The front page of a documentation folder: one line per page, grouped by the kind of question it answers.

## Fill in

Look for an existing docs folder, index and naming habit first, and extend those. If a site generator or hosted docs tool already defines navigation, fill its navigation file rather than adding a second index.

- {project}: project name.
- {page}, {question}: a link and the few words on what it answers. Link to a source; do not copy it.
- {decisions}, {postmortems}, {archive}: keep folder names the team already uses.
- {map}: where the "when this code changes, update that page" table lives.

List only sections that have at least one page. Empty headings and folders read as missing work and collect nothing.

## Skeleton

```markdown
# {project} documentation

## Start and how-to (first day: running in under ten minutes)
- {page}: {question}
## Reference (daily use: tables and pasteable commands)
- {page}: {question}
## Explanation and architecture (maintainers: why)
- {page}: {question}
## Operations (on call: deploy, settings, monitoring, rollback)
- {page}: {question}

## Decisions ({decisions}/, numbered files)
| No. | Title | Status | Date |
|---|---|---|---|

## Postmortems ({postmortems}/, one dated file per incident)
- {page}: {question}

Retired pages: {archive}/
Code-to-doc map: {map}
```

Rules that keep it true:

- Superseded decisions stay in the table and link to their replacement.
- Retiring a page others may link to: move it to the archive and leave a two-line pointer at the old place with the date and new location. Delete only a page that is wrong and unlinked, and only after the user says yes to deleting that page.
- Put generated API reference and doc comments next to the code; the index only links there.
- One page written for all four readers serves none of them.
- Check each pasted command against the directory the page states. Run only harmless ones; never run a deploy, a rollback or anything else that reaches a live service, but read it against the script or pipeline file. A stale command costs more than a missing page.
