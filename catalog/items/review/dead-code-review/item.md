---
name: dead-code-review
description: "Use when functions, files, components or libraries seem unused, never imported or rendered, or left over from a dropped feature. Proves each is unused, then deletes the safe ones in batches."
---
# Dead code review

Nothing is deleted on suspicion. List, prove, split, show, delete in batches, verify.

## When to use

- You are asked for unused code, files, styles, dependencies or documents.
- A removed feature left things behind.

## Not for

- A whole package or repository with several passes: use dead-code-sweep.
- Restructuring or tidying code that is in use.
- A bug hunt.

## Steps

1. Read earlier cleanup and migration notes and project instructions, including ignored local ones. Some dead-looking things are kept on purpose.
2. Name the area and whether this is report only. List candidates: unlinked pages, components never rendered, exports nobody imports, client request wrappers with no caller, unmatched style rules, endpoints and tasks nothing reaches, unused settings and arguments, commented-out blocks, unreachable paths, tests of removed things, empty framework stubs, unimported dependencies, docs of removed features, committed build output.
3. Treat any tool's "unused" list as leads only. Never install a tool just to get a number.
4. Prove each one, through every layer that applies:
   - whole-word search for the symbol, file name and path;
   - dynamic and lazy imports;
   - names built from pieces: search the fragments and the map or registry that assembles them;
   - files a framework loads by name or location;
   - build scripts, CI, templates, deploy and infrastructure files that name code as a string;
   - outside users: public API, published exports, bookmarked addresses.
   Do not count the file's own references or its tests: a helper only its test calls is dead. Two files that import only each other are dead together, so follow chains from real entry points.
5. Record the exact command and result as the proof line. A hit is not proof of use, and no hit is not proof of disuse.
6. Split. Safe: nothing refers to it, nothing can build its name, no outsider relies on it, nothing loads it by location. Risky: anything else, including what you cannot search. Report risky items; do not delete them.
7. Show one row per candidate: files and lines, proof, risk and why, removal order, check to run, how to restore. Stop for the decision on what to delete.
8. Take a baseline with {test command} and the project's build, type check and lint, so old failures are not blamed on you.
9. Delete the chosen items one root cause per batch (for example all that one removed feature left). Run the checks after each. On a new failure, restore that batch only, leaving other uncommitted work alone, and mark its items risky. Commit per batch only if commits were asked for.
10. Search again: each removal can orphan more. New finds need fresh proof and a new row.

### Extra proof before touching

| Item | Why |
|---|---|
| schema migration files | keep them, always |
| endpoints and redirects | outside clients and old links use them |
| scheduled task names | a scheduler calls them as strings |
| style selectors for widgets and generated markup | no source file shows the match |
| convention-named files | loaded without an import |
| decision records | stale-looking, still wanted |

### Where to look for leads

- JavaScript and TypeScript: an unused-export tool such as knip, the type checker.
- Python: vulture, deptry, unused-import lint rules. In Django-style apps also check URL configuration, settings lists, admin and signal registration, management commands, template tags.
- Go: the deadcode tool. Rust: compiler warnings, cargo-machete.

### Large inherited trees

First mark each file as own code, copied third-party code (headers, licence files, version markers) or build artifact. Then give each own module one verdict: core (keep), extract and merge (duplicated), rebuild (needed, too costly as is) or deprecate (retire, then delete with proof). A few sampled files can set a verdict, never justify a deletion.

## Stops

- Nobody has agreed what to delete: end with the report.
- The baseline cannot run: say so and delete nothing that only those checks could catch.
- A search tool is missing: use the platform's equivalent; never guess.

## Done means

- Each removed item has a proof line and each batch a check result.
- Risky items are listed with the reason, plus what was not searched (access logs and telemetry often do not exist).

## Failure modes

- A text search misses a name built at runtime, and the failure appears in production.
- One huge deletion leaves no clean rollback and no way to find the culprit.
- Green tests are read as proof for a path no test runs.
- Deleting a file that a build or check script reads as input.
