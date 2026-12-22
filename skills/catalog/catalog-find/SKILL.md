---
name: catalog-find
description: "Browse the catalog with the user: what fits this project, the shelves, one item's card, and how to get it."
disable-model-invocation: true
argument-hint: "[what you are looking for]"
---

# Find in the catalog

The user started this to look around. Show, let them choose, and change nothing.

Below, `catalog` in a command means `npx -y agent-daemon-memory@__RELEASE_VERSION__ catalog`. Its `start`, `find`, `show`, `browse` and `list` commands only read.

## 1. Where they are

- With the catalog tools: `catalog_list` with `what=project`, then `what=bundles`.
- Without: `catalog start` (detected stack, bundles that fit, shelves).

Nothing detected: ask what kind of work this is, what they build with and what hurts now.

## 2. Narrow

- They said what they want: `catalog_search`, or `catalog find "<words>"` with `--stack` and `--field` if known.
- They want to browse: `catalog_list` with `what=categories` (add `of=<category>` for its items), or `catalog browse` then `catalog browse <category>`.

Show a few rows at a time, each with what it is for and what it is not for.

## 3. Preview

For the one they pick: `catalog_get` with `part=meta`, or `catalog show <id>`. Read its text only if they ask.

## 4. Hand off

- To use it now: read it (`part=body`) and follow it under the user's instructions and the project's rules.
- To install it: give them the command to type, and do not run it: `npx -y agent-daemon-memory@__RELEASE_VERSION__ catalog install <id>`. A release that cannot install yet says so and changes nothing: offer the item's text instead.
