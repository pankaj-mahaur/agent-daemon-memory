---
name: schema-driven-content
description: "Use when adding a frontmatter or data field, or when half-filled YAML or CMS entries pass the content checker, then crash the build or render blank pages. Helps reject bad entries early."
---
# Schema driven content

A record can satisfy its schema and still never appear. Locate what the page reads before you say an edit is visible.

## When to use

- Content lives as structured data checked against a schema, in files or in a content management system.

## Not for

- Database modelling or copywriting.

## Steps

1. Check installed versions, then the official docs for those versions. Where two generations of content tooling sit side by side, settle by searching which one serves this code.
2. Trace the field from storage to the screen or feed that shows it.
3. Store every fact once. Derive the rest: no hand-typed ordinals, locale stored once with language tags derived, route lists built from content so a new page is not skipped. Name a field after what it holds.
4. When data fails the schema, fix the data. Make a field required only if existing records can be backfilled.
5. Run a fast friendly validator before the framework check. Order errors root cause first, naming file and field.
6. Apply the guards in `references/validator-guards.md`, and prove each new rule with one broken record on a copy.
7. Wrong behaviour: reproduce it in a test before changing code. Refactor of content or templates: compare built output before and after.
8. After a content change, refresh every affected route, the sitemap and caches. With a CMS, validate again where the app reads it.
9. In a CMS, write down who may read, create, update and delete, and keep it that tight. A schema edit travels with its migration and fresh types. Hook code that calls the local API hands the current request on.
10. For each content type, keep the page in `references/content-type-runbook.md`.

## Stops

- The only way to pass is loosening the schema or widening access.
- A migration or seed run would overwrite edited content: back up and ask first.
- A runbook question belongs to the user (what is public, what is deleted).

## Done means

The validator and `{test command}` pass, the changed value is visible where it is consumed, and each new rule was seen to reject a broken record.

## Failure modes

- A list of allowed keys counts as a use of every key, so dead keys never show.
- A partial update leaves out a list and the system empties it.
- A seed loader rerun, or run in another order, replaces edited records.
