---
name: adapt-glossary
description: "Use when add-on, overlay, preset, bundle, kit, profile, rule, learning, map or ledger get mixed up while fitting the catalog to a project. Says what each is and where it lives."
---
# Adaptation words

Words that collide when you fit the catalog to a project. When a sentence could mean either sense, write the longer name.

## Catalog things

| Word | Is | Lives | Not to be confused with |
|---|---|---|---|
| item | one published unit of the catalog, with a kind | the catalog | your project's own skill |
| preset | an item that names one setting of an existing engine: size, rounds, roles, stops | the catalog; typed by name | a bundle, which only lists items |
| bundle | a curated list of items for a field or journey, each with a reason | the catalog | a kit, which is chosen for one project |
| kit | the small set chosen for this project from evidence in its files | a proposal you accept or reject | a testing kit, which is a single item about test setup |

A bundle is a starting list; a kit is the answer for one repository. Copying a whole bundle skips the choosing.

## Project-side things

| Word | Is | Lives | Not to be confused with |
|---|---|---|---|
| add-on | your local extension of one catalog item, recording which item and version it derives from | your own files, never the public catalog | an edit to the installed copy, which drifts when the item changes |
| learning | a past correction: when, symptom, cause, fix, and when it does not apply | memory, as a pending note until you accept it | a rule |
| rule | a standing instruction with a reason and exceptions | a file under `docs/rules/` plus a one-line pointer you add to the instruction file | a learning |

Pick between the last two by the verb. "This happened; watch for it" is a learning. "Always or never do this" is a rule.

A rule file that nothing points to is not read. Add the pointer line in the same change.

## Overlay: two senses

- **Local overlay**: the private layer on your machine that holds add-ons. It adds project detail to catalog items.
- **Flows overlay**: a committed `flows-overlay.json` file for one repository. Once each user accepts it, it can lower the wave cap and narrow the saved run profile; checks, role text and bindings are only recorded.

Say "local overlay" or "flows overlay", never "the overlay".

## Profile: two senses

- **Project profile**: a short card of what a repository is: stacks, size, risk signals. In a monorepo there is one per package.
- **Run profile**: a flows setting (`default`, `quality`, `budget`, `inherit`) for how strong a run should be.

## Records

| Word | Is | Answers |
|---|---|---|
| map | the accepted outline of the project's parts, usually `docs/architecture.md` | where does this live |
| ledger | a running table where each row has a state and rows are not dropped | what was done, what is open |

A map is rewritten when the code moves. A ledger is added to: close a row with its reason instead of deleting it.

## Which one do I need

| You want to | Use |
|---|---|
| Add project detail to a catalog item | add-on |
| Keep a lesson from a mistake | learning |
| Bind behaviour from now on | rule |
| Lower the wave cap or narrow the saved run profile in one repository, for each user who accepts it | flows overlay |
| Start a new field from a list | bundle |
| Decide what this repository enables | kit |
| Track work across sessions | ledger |
