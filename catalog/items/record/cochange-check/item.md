---
name: cochange-check
description: "Use when code changed and the documentation may now be out of date, before a commit or pull request. Lists pages and setup instructions that no longer match the diff, without editing them."
---
# Co-change check

Read when: code has changed and you are about to commit, open a change request or merge, and no one has checked the docs against it.

The check warns. It does not edit, block or fail a build.

## Collect the change

Pick one scope and say which one in the report.

```text
range:        git diff --name-status -M {default branch}...HEAD
uncommitted:  git diff --name-status -M HEAD
new files:    git ls-files --others --exclude-standard
```

The three-dot range starts at the point where the branch left {default branch}, so later work on that branch is not counted. For uncommitted work, run the last two: a diff does not list untracked files, and a new module is the change most likely to lack a doc.

Then read the removed and added lines, not only the file list. Note the names that changed: routes, commands, flags, env var names, config keys, paths, version numbers, and visible UI text. A changed body with the same names and behaviour needs no doc.

## Map areas to docs

1. If the project has a doc map with anchors, take every row whose anchor matches a changed path.
2. Also search the docs for each old name. Do this even when the map matched, and use the union, because maps lag behind renames.

```text
git grep -n -F --untracked -e '<old name>' -- '*.md' '*.mdx' '*.rst' '*.adoc' '*.txt'
```

The patterns are common doc types. Set them to the types this project writes docs in, or a clean result only means those files were not searched.

3. A new name has no old text to find. Search for its neighbour, such as the sibling command or the other env vars in the same block. The list that names the siblings is where the new one is missing.
4. Include instruction files for agents, the readme and deploy notes. Skip changelogs and dated records as places to correct: old names belong there.

Screenshots are not found by text search. If visible UI changed, list the docs that embed pictures of that screen.

## Judge each pair

| Code | Doc | Verdict |
|---|---|---|
| behaviour or name changed | untouched and states the old one | code changed, doc untouched |
| behaviour or name changed | touched, old name still present | partly updated |
| behaviour or name changed | touched, matches | fine, do not list |
| new surface | no doc mentions it or its siblings | undocumented |
| internal only | any | fine, do not list |

A touched doc is not a fixed doc. Search for the old name again inside it.

## Report

At most 40 lines. Put user-facing gaps first (install, commands, configuration), then internal ones. If more remain, end with the count left out.

```text
scope: range against {default branch}, 7 files
code changed, doc untouched
- src/cli.js renames --out to --output
  docs/usage.md:41 still says --out
  idea: -  run build --out dist
        +  run build --output dist
undocumented
- new env var CACHE_DIR, not in the env table of README.md
not checked: screenshots
```

Each gap gets one patch idea: the line as it is and as it should read. Write it from what the code does now, not from the commit message. If you cannot tell what the code does, say so in place of a patch.

A clean result states the scope and what was searched. "Docs are fine" without that cannot be told apart from not looking.

## Traps

- The range is empty because you are on {default branch} itself. Use the uncommitted scope or name a base commit.
- Searching for the new name only. It finds the docs already updated and none of the stale ones.
- Short names such as "run" or "id" flood the search. Search the full command or key, with its prefix.
- Deleted code: docs that describe it are the gap, and no new name will lead you there.
