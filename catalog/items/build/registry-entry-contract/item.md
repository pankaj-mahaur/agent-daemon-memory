---
name: registry-entry-contract
description: "Use when adding another provider, model, role, status or option to a list the code defines, such as a registry, enum or allow-list, so the type, the UI and the server all get it."
---
# Registry entry contract

One source declares the members; everything else is derived from it. The costly drift is a second hand-written list: a member reaches the type and never the server, and users get a rejection for a choice the screen offered.

## When to use

- A typed registry, allow-list or small closed set gains or changes an entry.

## Not for

- Something with no registry yet and only one caller. Keep a plain value.
- Writing the reusable checklist for a repeating change: that is a touchpoint recipe.

## Steps

1. Read the entry type, every consumer and two existing entries.
2. Pick a stable id in the project's casing. It ends up in URLs and saved records, so never rename or reuse one. Retire it instead, following the project's rule for old records.
3. Name the exact target or endpoint and a pinned version. A floating "latest" changes behaviour with no code change.
4. Declare inputs with types, allowed values and defaults so the entry works with no extra setup.
5. Keep one provider's quirks in its adapter. If several entries need the same new field, extend the shared schema properly instead of adding one-off fields.
6. Where the transport allows, pass large payloads as hosted links, not inline encoded data.
7. Add in groups of about five to ten, so a bad entry is easy to find.
8. Pass each new entry through every helper that reads the registry: list, lookup, validate, request build, response parse.
9. For a closed set, keep in one module the values array, the type derived from it, labels, the server allow-list and related limits. Runtime values do not belong in a type-only declaration file.

| Stack | Detail |
|---|---|
| TypeScript | `references/stack-typescript.md` |
| Other typed languages | one enum or table as source, plus a test that every member has a label and is accepted by the server |

## Stops

- An id already in stored data would have to change.
- The entry needs a field that changes what existing entries mean.

## Done means

The entry passed every registry helper, the labels and server allow-list include it without a second hand edit, and `{test command}` passes.

## Failure modes

- An exhaustiveness check that only proves each listed value belongs to the union. It never notices a missing one. Prove yours fails: on a scratch copy, add a member without its label and run the type check.
- A large batch hides one broken entry.
