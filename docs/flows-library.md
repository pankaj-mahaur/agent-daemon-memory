# Flows: items adopted from a recipe library

The flows layer ships recipes for work beyond a plain feature. This page records what was taken from the project's working library of presets, workflows and skills, what was not, how each item is classed, and how personal content is kept out. It covers part M2 of the main release plan. The sources live under `flows/packs/` and merge onto the flows port without wiring.

## Adopted from the library

Everything that is generic was rewritten in the product's voice (second person, for any user) and ships. Everything that depends on one person's accounts, voice, clients or machines does not.

Classes (every item has exactly one):

| Class | Meaning | Listing cost |
|---|---|---|
| model-invocable | The model may trigger it. Only the memory skill, `verify-change` and `next` are in this class | counted against the 5,000-character cap |
| typed | A command of the `flow` plugin that you type, such as `/flow:build` | 0 |
| pack | A typed item of an optional pack plugin (`flow-<pack>`), reached through `next`'s grouped catalog | 0 |
| reference | A guidance file a preset or skill reads on demand; no command | 0 |

None of the newly adopted items is model-invocable. None adds a top-level typed command to the `flow` plugin: the menu stays at its cap of 15 typed commands per plugin.

### Presets (25 in the source set)

| Source preset | Result | Class | Where |
|---|---|---|---|
| `adopt-repo` | shipped (new) | pack | `flow-playbooks` |
| `bake-off` | shipped (new) | pack | `flow-playbooks` |
| `session` | shipped (new), renamed `bearings` | pack | `flow-playbooks` |
| `incident` | shipped (new) | pack | `flow-playbooks` |
| `research` | shipped (new) | pack | `flow-playbooks` |
| `wrap-up` | shipped (new) | pack | `flow-playbooks` |
| `feature` | already built as `build` | typed | `flow` |
| `quick-change` | already built: the chat depth of `build`'s size-up | typed | `flow` (no separate command) |
| `bugfix` | already built as `fix` | typed | `flow` |
| `review` | already built as `critique` (the host has `/review`) | typed | `flow` |
| `big-build` | already built as `project` | typed | `flow` |
| `delegate` | already built as `parallel` | typed | `flow` |
| `audit-sweep`, `refactor`, `tidy` | already built | pack | `flow-engineering` |
| `server-change` | already built | pack | `flow-security` |
| `ui-build`, `figma-page` | already built | pack | `flow-frontend` |
| `ship` | already built as `ship-it` (the host has `/ship`) | pack | `flow-release` |
| personal preset 1 | never | none | applies in one person's own voice to that person's own accounts |
| personal preset 2 | never | none | a message written under one person's name, in that person's voice |
| personal preset 3 | never | none | a content pipeline for one person's own channel |
| personal preset 4 | never | none | a loop for one person's own clients |
| personal preset 5 | never | none | a feedback loop for one person's own clients |
| personal preset 6 | never | none | registers projects in one person's own assistant |

Totals: 25 presets, of which 6 are shipped as new, 13 were already built, and 6 are never (personal).

### Workflows (18 in the source set)

| Source workflow | Result | Class | Where |
|---|---|---|---|
| `nudge-loop` | shipped (new) | pack | `flow-playbooks` |
| `commit-ship` | shipped (new) | pack | `flow-playbooks` |
| `recon` | shipped (new) | pack | `flow-playbooks` |
| `spike` | shipped (new) | pack | `flow-playbooks` |
| `autonomous-loop`, `review-fix-loop` | already built inside `iterate` | typed | `flow` |
| `implement-slice` | already built inside `build` | typed | `flow` |
| `fanout` | already built inside `parallel` | typed | `flow` |
| `triage` | already built inside `fix` | typed | `flow` |
| `plan` | already built as the `plan` block (only ever typed as `/flow:plan`) | typed | `flow` |
| `plan-review-loop`, `research` | already built inside `project` and the new `research` preset | typed | `flow` |
| `docs-update` | already built | pack | `flow-release` |
| `verify` | covered by the verify pack | model-invocable | memory (`verify-change`) |
| `debrief` | covered by the `retro` block and the `layman-debrief` item | typed | `flow` |
| `handoff` | covered by memory's own handoff | reference | memory |
| `capture` | never: memory's own capture and review is the product (`remember`, `review`, `mistakes`) | none | memory |
| one personal logging workflow | never | none | writes into one person's own logging system |

Totals: 18 workflows, of which 4 are shipped as new, 12 were already built or covered, and 2 are never (one personal, and `capture`, which memory's own capture replaces).

### Skills (21 in the source set)

| Source skill | Result | Class | Where |
|---|---|---|---|
| `spend-guard` | shipped (new) | pack | `flow-habits` |
| `long-run-continuity` | shipped (new) | pack | `flow-habits` |
| `status-snapshot` | shipped (new), renamed `progress-check` | pack | `flow-habits` |
| `layman-debrief` | shipped (new) | pack | `flow-habits` |
| `backlog-grooming` | shipped (new) | pack | `flow-habits` |
| `competitor-teardown` | shipped (new) | pack | `flow-habits` |
| `stakeholder-message` | shipped (new) | pack | `flow-habits` |
| `final-review`, `git-accident-recovery`, `git-etiquette`, `safe-scripted-edits`, `windows-safe-commands`, `worktree-lifecycle` | already built | pack | `flow-engineering` |
| `security-advisory-triage`, `server-ops-safety`, `web-app-security-patterns` | already built | pack | `flow-security` |
| `session-docs-sync` | already built | pack | `flow-release` |
| `preview-share` | already built | pack | `flow-frontend` |
| `guided-walkthrough` | never | none | handing the user one step at a time to run is not how the agent works here |
| personal skill 1 | never | none | a resolver for one person's own assistant registry |
| personal skill 2 | never | none | one person's own dictation habits |

Totals: 21 skills, of which 7 are shipped as new, 11 were already built, 1 is left out, and 2 are never (personal).

Pack skills already built keep the item kind `skill`, which lists them while their pack plugin is installed. The budget pass (M4) decides whether to type them.

## What was written, and how

Two new packs, both typed only, so they add nothing to the model's listing:

- `flow-playbooks` (10 typed commands): presets `adopt-repo`, `bake-off`, `bearings`, `incident`, `research`, `wrap-up`; workflows `commit-ship`, `nudge-loop`, `recon`, `spike`.
- `flow-habits` (7 typed commands): `spend-guard`, `long-run-continuity`, `progress-check`, `layman-debrief`, `backlog-grooming`, `competitor-teardown`, `stakeholder-message`. These were skills in the source set. A pack item of kind `skill` is listed to the model, so they ship as the typed `workflow` kind instead.

Each item carries a provenance record in its pack's `pack.json` (`from`, `origin: own`, `license: MIT`, and a note), the same as the existing packs. Each has the same fixed sections: when to use, steps, defaults, done means and failure modes. A recipe you typed runs to its end and asks nothing: "Defaults" says what it does where a choice is open. It does what can be undone and lists the rest as not done. It commits, deploys, deletes for good or spends only as far as your request says so. `ship-it` pushes only if your request says so; the other recipes print the push for you to run.

### Renamed to avoid a clash

| Source name | Shipped as | Why |
|---|---|---|
| `session` | `bearings` | a bare session or status name would sit beside the host's own commands |
| `status-snapshot` | `progress-check` | the host has `/status` and memory has a `status` verb |

### Reachable through `next`

New items are not top-level commands. `next` lists them in its grouped catalog (the catalog text lands with the port, since `next` belongs to the `flow` plugin). Proposed groups:

| Group | Items |
|---|---|
| Start and understand | `bearings`, `recon`, `spike`, `research`, `competitor-teardown` |
| Change and compare | `adopt-repo`, `bake-off`, `nudge-loop`, `spend-guard` |
| Close and hand over | `commit-ship`, `wrap-up`, `layman-debrief`, `stakeholder-message`, `progress-check` |
| Long runs and trouble | `incident`, `long-run-continuity`, `backlog-grooming` |

## Keeping personal content out

`node scripts/check-flows-personal.mjs` scans every `.md`, `.json` and `.js` file under `flows/` (`npm run check:flows-personal`; `--root <dir>` scans another folder). It exits 1 on a finding.

- Generic patterns, always on in CI: drive paths and mounted-drive paths, home paths, `author:` and `origin:` fields in front matter, third-person wording about a person ("he says", "his voice", "the owner"), text in another script, Hinglish trigger phrases, real addresses and logins, email addresses.
- Reserved names: no preset, block, pack name or pack item may take a host built-in or a memory name (`loop`, `review`, `plan`, `debug`, `status`, `verify`, `ship`, `init`, `goal`, `compact`, `context`, `clear`, `memory`, the bundled skills, the memory verbs and typed commands). The one pass is the core `plan` block, which is only ever typed as `/flow:plan`.
- Private terms: names and project words that must never ship are not listed in this repository, because the list itself would leak them. Keep them in an untracked file, one per line (`#` for comments), and point `AD_PRIVATE_DENYLIST` at it. The lint reads it when set. If the variable is set and the file cannot be read, the lint fails instead of reporting clean.

Run it with the list before every push that touches `flows/`:

```
AD_PRIVATE_DENYLIST=/path/to/untracked/list.txt node scripts/check-flows-personal.mjs
```

`test/flows-personal-lint.test.mjs` pins each rule on a named mutation, and `test/flows-library.test.mjs` checks the new packs (front matter, provenance, classes, names, defaults, goldens); `test/flows-no-questions.test.mjs` checks that no preset, block or pack text asks or waits. Goldens live in `test/golden/flows/packs/<pack>/`, each with a `no-workflows/` leg: the skill-only rendering for hosts or plans where workflows are off. These items have no script, so the two legs are the same bytes, and the test asserts they stay that way.

## Wiring after the port

The sources need no wiring to merge. To light them up once the flows port is in:

1. Add `playbooks` and `habits` to `PACK_NAMES` in `src/flows/packs.mjs`, and to `EXPECT` in the port's pack test.
2. Add the two plugins to the packs marketplace build.
3. Put the grouped catalog above into `next`.

Until then `test/flows-library.test.mjs` skips its port-dependent check and every other check runs.

## The same items in the catalog

From 3.6.0 (beta) the 36 items of the six pack folders under `flows/packs/` are also items of the
[catalog](catalog.md), with the same ids and a newer text. Nothing moves for you:

- The pack plugins and their typed commands stay as they are.
- A catalog install is a separate copy under the same or your own name (`--as`). It never writes over a
  skill folder the catalog did not write.

For maintainers: the catalog's text of these 36 is a newer one, so each is listed under `replaced` in
`catalog/migration-exempt.json`. Until the packs retire, the pack source stays the one to edit for the packs, and the
catalog item for the catalog ([how](catalog.md#the-content-pack-items)); `test/catalog-migration.test.mjs` checks the list.

## Checking against the preview validators

Before the port, the new packs were checked with the pack validator from the `flows/preview` branch of the Agent Daemon repository, copied into a scratch folder outside this repository: load each pack with `loadPack(name, <repo>/flows/packs)`, then `checkPack(pack, renderPack(pack), { others })`. Both packs reported clean (provenance, licence, names, budgets, safety lint, personal wording), and the goldens were produced by that renderer.
