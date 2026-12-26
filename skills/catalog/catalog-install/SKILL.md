---
name: catalog-install
description: "Plan a catalog install, update or removal with the user, and print the command they type."
disable-model-invocation: true
argument-hint: "[item or bundle]"
---

# Install from the catalog

The user started this to put catalog items in place. You plan and explain; they type the command that writes.

Below, `catalog` in a command means `npx -y agent-daemon-memory@__RELEASE_VERSION__ catalog`. Its `plan`, `status`, `verify` and `doctor` commands write nothing.

Never run `catalog install`, `uninstall`, `update`, `pin`, `unpin`, `adapt` or `use` (`use --print` only reads), and never write the files yourself in their place. They run only in the user's own terminal.

## 1. What

- A name or a task, not an id: `catalog_search`, or `catalog find "<words>"`.
- A whole set: `catalog suggest` names up to 3 bundles.
- Already installed: `catalog status`.

## 2. Plan

Run `catalog plan <id>` (or `catalog plan --bundle <id>`) and show the lines. Options:

- `--scope user` for every project of theirs; the default is this project.
- `--host <name>` installs into another host's folders; without it, Claude Code's.
- `--as <name>` when the plan says the name is taken.
- `--listed` only if they want the model to pick the skill itself. Items are typed by default.

Members a bundle keeps on demand are named in the plan and not installed: install one by its id if they want it.

A refused line is a stop: say why and what would change it.

In read-only mode all of this still works: planning writes nothing, and a catalog item proposed at wrap-up is only saved for the user's review. The end-of-session wrap-up is offered there, not run by itself.

## 3. Hand off

Print the one command, with the same options as the plan, for them to type:

`npx -y agent-daemon-memory@__RELEASE_VERSION__ catalog install <id>`

It prints the plan again and asks before writing. A rule is never installed: the plan says where they place it.

## 4. After

- `catalog status` shows what is there; `/reload-skills` if a new name is missing.
- Later: `catalog update` keeps their edits, `catalog uninstall <id>` removes only files they did not change.
