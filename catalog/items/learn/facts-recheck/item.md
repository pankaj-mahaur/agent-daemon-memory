---
name: facts-recheck
description: "Use when docs or a README may state old versions, counts, paths or commands, such as before a release or after a rename or removal. Checks each listed fact against its source and proposes fixes."
argument-hint: "[doc paths or fact ids]"
---
# Facts recheck

Keep the specific values that documents state true. Only registered facts are checked, and a check that cannot run is never counted as clean.

## When to use

- Before a release, or after a version bump, a rename, a moved file or a removed part.
- Someone asks whether the numbers in the docs are still right.

## Not for

- Comparing whole documents with code behaviour, prose included.
- Rewriting a document or syncing instruction files.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | light |
| scope | project |
| roles | none |
| gate | per-action |
| isolation | none |

1. Take today's date from the system clock. Note files with someone else's uncommitted changes; there, touch only your own lines.
2. Find the register. Look for an existing one; if none, propose docs/facts-register.md. One entry per fact: id, claim, every file and line stating it, one check, last value, date checked, how to confirm it by hand.
3. To add a fact, find all its statements with an exact text search for the value, then search for other wordings (synonyms, written-out numbers, semantic search if present) and join the results. An index can lag, so the text search is required.
4. Give each entry one check in one of these forms. Never put a free shell line in a register: anyone who can edit the repository could make you run it.

```text
exists <path>
count-glob <pattern>
grep-count <pattern> <path>
json-key <file> <key>
script-exists <name>
version-equals <file> <key>
```

The agent evaluates these forms itself with its file and search tools; no runner is assumed. What is read from the source is the true value, compared with what the documents state (the entry's last value):

- `exists`: whether the path is there; a document naming it is stale if not.
- `count-glob`: the number of files matching the pattern, against the stated count.
- `grep-count`: the number of lines in the file matching the pattern, against the stated count.
- `json-key`: the value at that key of a JSON file, against the stated value.
- `script-exists`: whether the project manifest declares a script of that name, as the documented command assumes.
- `version-equals`: the version declared under that key in the named manifest, against the version the documents state.

One complete entry:

```text
id: runtime-min-version
claim: the minimum runtime version is 20
stated in: README.md line 12, docs/install.md line 8
check: json-key package.json engines.node
last value: >=20
checked: 2026-01-15
by hand: open package.json and read engines.node
```

5. Prove the checker can fail. Copy one document to a scratch folder, plant a wrong value and see the mismatch; see the true value match. Do this for each check form in use.
6. Run the checks against the source of truth, not against another document. A line that does not parse is an error. A missing or unreachable source is UNKNOWN; list those first.
7. A zero from a text count can mean a wrong path or pattern. Confirm the file exists and the pattern finds a known line. A match inside a comment is not the real declaration.
8. Compare the result with every place the fact is stated. They must all read the same. With three places and one stale, list all three and mark the stale one.
9. Report each mismatch: id, file and line, stated value, true value, source, proposed edit, how to confirm. Note scripts or documents that depend on the changed value. Name secret keys only, never values.
10. Offer one treatment per stale statement and apply only what the user accepts:

| Case | Treatment |
|---|---|
| Wrong value | edit in place |
| Whole document outdated | banner: superseded on a date, with the new path |
| Same text in two places | one home, links elsewhere |
| Thing removed | mark retired with the date |
| Nothing worth keeping | delete, only on an explicit yes |

Changelogs, logs and dated banners are history and keep their old values.

11. Search the old values again (none outside history), check relative links, rerun the checks, then write the new value and date to the register. Facts you could not confirm stay marked unverified.

## Stops

- The planted wrong value is not caught: fix the check before trusting any result.
- The source of truth is ambiguous, for example two manifests give different versions: ask which one rules.
- An edit would overwrite another person's uncommitted lines.

## Done means

Every registered fact is current, changed with approval, or listed as mismatch or UNKNOWN. Old values are gone outside history, and the register carries the new dates. Hand any lesson worth keeping to wrap-up.

## Failure modes

- The expected value was copied from the file being checked, so it can only agree.
- A skipped check left out of the report, which then reads as all clear.
- The register covers one statement of a fact and misses the other two.
- A cached or old server answers a version question for the new build.
