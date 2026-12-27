# Keep or cut a line

Read when: a line is about to go into the instruction file, or a long file needs trimming.

A 2026 study of repository context files found that they did not generally raise task success, raised inference cost by over 20% on average, and that repository overviews did not help. They were useful for non-standard practices. So the costly mistake is pasting in a generated project overview: it reads well, passes review and goes stale at the next refactor.

## Five questions per line

Ask them in order. The first failure removes or moves the line.

| # | Question | If it fails |
|---|---|---|
| 1 | Would an agent miss this after reading the code, manifests and tool config? | Delete. It can be inferred. |
| 2 | Would a mistake follow without it? Name the mistake. | Delete. |
| 3 | Is it true today? Run the command if that is safe, open the path. | Fix or delete. |
| 4 | Does it apply to most sessions here? | Move it next to the code it concerns, or into a scoped rule. |
| 5 | Is prose the only way to hold it, with no linter, hook, test or setting that could enforce it? | Enforce it there and drop the line. |

| Line | Verdict |
|---|---|
| "The source folder contains the source" | Delete: question 1 |
| "Write clean code" | Delete: no nameable mistake |
| "Seed the database first, or tests fail" | Keep |
| "Indent with two spaces" (a formatter does it) | Delete: question 5 |
| "Change the schema, never the generated client" | Keep |

## Pruning a long file

1. Find every instruction file first, including parent and nested ones, so no rule is copied twice and no two disagree.
2. Mark each line keep, move or delete, with the question number.
3. Show the list before editing. A rule that looks obvious may record a past incident: ask what went wrong without it.
4. Compare a few real tasks before and after. A shorter file is not proof of a better one.

## Where a kept line goes (Claude Code)

- Files in the directory tree above the working directory load at launch. Files in subdirectories load on demand, so put area-specific rules there or in path-scoped rules.
- Splitting with imports tidies the file but saves no context: imports load with the file that imports them.
- Longer files reduce adherence, so keep the line limit per file.

Other agent tools load files differently; check their documentation.

## Source

```print
https://code.claude.com/docs/en/memory
https://arxiv.org/abs/2602.11988
```
