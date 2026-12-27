---
name: feature-module-contract
description: "Use when writing down how feature modules are laid out in a UI app: folder shape, size limits, state interface, required states, import direction and listed exceptions."
---
# Feature module contract

Read two existing features first and write down what they really do. A rule the code breaks everywhere, with no listed exception, gets ignored as a whole. Install as `docs/conventions/feature-modules.md`, after looking for a conventions file that already covers this.

## Fill in

- {features folder}: where one folder per feature lives
- {public entry}: the only file other features may import
- {soft limit} and {hard limit}: lines at which a component is considered for splitting, then must be split (starting points: 250 and 400)
- {state members}: the minimum a feature's state exposes, for example past results, current request, set input, run, cancel
- {layer order}: who may import whom, for example pages, then components, then hooks, then library code, never upwards
- {direction check}: one search or lint command that lists breaches
- {expected hits}: the count that command returns today
- {exceptions}: each with path and reason, or "none"
- {entry registration}: route, menu or registry where a feature is wired
- {placement rows}: one table row per kind (screen, component, hook or store, pure helper, service call, test, shared types) with the folder and naming rule seen in the two features read. A common starting point, to replace where the project differs: feature folder root, components/, hooks/, lib/, services/, test next to the file, a types file

## Skeleton

```markdown
# Feature modules
One folder per feature under {features folder}. Outside code imports only {public entry}.

| You are adding | Goes in | Name |
|---|---|---|
{placement rows}

Size: consider a split past {soft limit} lines, always split before {hard limit}. A second concern also means a new file. Search for an existing piece before making one. A split that only moves lines to satisfy the number is not a split.
State, at least: {state members}
Every view that fetches or generates has loading, empty and error states.
Imports: {layer order}
Check: {direction check}, expected hits today: {expected hits}. A higher number is a new breach.
Exceptions (each covers only its own case): {exceptions}
A new feature delivers: folder, public entry, {entry registration}, state members, three view states, types, tests, one docs line.
Review grading: breaks direction is serious, misplaced file is medium, naming is minor.
Do not keep an old copy of a feature beside its replacement, or re-export stubs that only keep old paths alive.
```

Before you commit the file, plant one forbidden import on a scratch copy and run the check. If the count does not rise, the check cannot fail: fix it.
