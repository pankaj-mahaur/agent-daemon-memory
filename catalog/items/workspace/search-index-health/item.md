---
name: search-index-health
description: "Use when a local search over markdown notes or docs finds nothing, returns old or foreign hits, or must be reindexed with its link graph after files were added or moved."
---
# Search index health

Refresh two local layers over the same markdown files: a ranked search index ("where is X") and a link graph ("how does X connect to Y"). A stale or empty index looks exactly like a topic with no notes, so every refresh ends with queries that must return hits.

## When to use

- You are asked to reindex or refresh the graph, or many files were added, edited or moved.
- The project folder moved, or a query returns nothing, another project's files or old text.
- A session is about to rely on search or graph answers.

## Not for

- Writing or reorganising the notes themselves.
- Searching source code.

## Steps

Commands depend on your tools. Read the matching file first:

| File | Read when |
|---|---|
| `references/search-qmd.md` | the search index is qmd |
| `references/graph-graphify.md` | the graph is built with graphify |

1. Verify each collection (a named root folder plus an include pattern). The root must exist and be the intended one, and the file count non-zero and near what the folder holds. A registered collection proves nothing: after a move it can keep the old path, still be listed and hold no files. Once the right root is agreed, repair it as the search file shows.
2. Check the include pattern and the exclusions. Keep other projects, vendored copies, generated and build output and mirrored folders out; a byte copy returns every hit twice. Do not assume the version-control ignore file is honoured, which is why the include list is explicit. Folders starting with a dot may be skipped silently: list the indexed files to check.
3. If a tool upgrade is part of the job, upgrade **before** embedding. A new embedding scheme can orphan every vector and waste a full embed.
4. Run in this order, one index-changing command at a time: fix paths, clean orphaned records, update the text index, embed, rebuild the graph.
5. Scope each command to this project's collections where the tool allows it. A bare update may scan every collection on the machine.
6. Check that pending embeddings for your collections reach zero; embed again if not. A global status may count other projects' backlog. A long first embed can run in the background.
7. Rebuild the graph. The structural rebuild from files and links is cheap. A model-based semantic pass costs money: keep the records of files that did not change, and when more than roughly 200 have none, state how many model calls or agents it will take and settle the scope before starting.
8. Run one exact-word search, one natural-language search and one graph query, each scoped and each on a topic you know exists.
9. Report files per collection, pending count, graph size against the last run, broken links and anything skipped. Do not expect either tool to list broken links: check each relative link target in the indexed markdown files with a small script, or report them as not checked.

## Stops

- A collection root is missing or points somewhere unexpected: show both paths and ask which is right, then repair it.
- A cleanup would remove far more records than the change explains: an unmounted or moved folder looks like mass deletion.
- The semantic pass is above the threshold and scope is not agreed.
- A broken link points to a document that does not exist: creating it is the user's decision.

## Done means

- No collection reads zero files, and pending embeddings for yours are zero.
- All three verification queries returned the expected documents.
- The report states what was rebuilt and what is older, such as a semantic layer that was not rerun.
- If you edit indexed files again in the same task, refresh before trusting an answer.

## Failure modes

- A verification query is empty: the refresh failed, go back to step 1.
- The graph lacks connections you expect: list the broken links (step 9), which are missing edges. Rewrite a link only after the new target is confirmed to exist.
- A graph script crawls on a network or slow mount: it may be resolving every link on disk. Normalising the path as text is enough.
- Fresh clone, no graph: the output folder is a local build artifact and belongs in the ignore file.
