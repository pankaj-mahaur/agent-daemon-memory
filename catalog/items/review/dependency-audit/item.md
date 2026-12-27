---
name: dependency-audit
description: "Use when you ask whether the libraries and packages a project depends on are out of date, have security vulnerabilities, sit unused or carry licence trouble, and what to fix first. Changes nothing."
---

# Dependency audit

Survey and rank. Do not install, upgrade, remove or edit a manifest or lockfile.

## When to use

- You want to know which dependencies are vulnerable, outdated, unused, badly licensed or bloated.
- A periodic health check, a release or a handover is coming.

## Not for

- One pasted advisory and the question "are we affected?". That is advisory triage.
- Carrying out the upgrades. Hand the findings on.
- A security review of your own application code.

## Steps

1. **Find every manifest and lockfile**, in every ecosystem and subproject. Mark direct or transitive, and production or development. Add what no package manager lists: vendored folders, container base images, CI actions and runner images, bundled runtimes.
2. **Check each lockfile matches its manifest.** A stale one makes every result wrong. Compare without writing, as the reference shows. Report it; do not regenerate it.
3. **Run the read-only checks**, one for each column: outdated, known vulnerabilities, unused and undeclared, licences, install scripts, size and duplicates. Some send your package list to an outside service; say so first. Some run code or write files even though they sound passive.

| File | Read when: |
|---|---|
| references/ecosystem-commands.md | you pick the commands for an ecosystem |

A check with no tool is recorded as "not run" with the reason.

4. **Take the version from what is installed**: the lockfile's resolved version, the tool's own version output or the image digest, never the declared range.
5. **Judge each hit on three things:** reachable (is the affected part used here: yes, no, unknown), exposure (ships and is reachable from outside, or build and test only) and effort (patch, minor, major with breaking changes, no fix, replace).
6. **Rank:** reachable, exposed and serious first; then production but unreachable or unknown; then build only; then hygiene. Unknown is never rounded down to no.
7. **Treat unused results as leads.** Search config files, plugins loaded by name, scripts and dynamic imports before calling one unused.
8. **Check supply chain basics:** lockfile committed with integrity hashes; no wildcard or "latest" ranges; no names that look like misspellings of well-known ones; private names protected from being claimed on a public registry (scope or registry pinning); an audit step in CI.
9. **Flag, do not judge, licences.** MIT, BSD, ISC and Apache-2.0 (keep its notice file) are normally fine. Copyleft, custom, unknown or missing goes to a person: no licence means no right of use was granted.
10. **Note weak health** on direct dependencies: no release or commit in about two years (unless small and complete), unanswered issues, one sporadic maintainer, failing or no CI, breaking changes in minor releases.
11. **Write one table**, then one line per check saying what it covered (with "nothing found" where true) and a list of what could not run.

```text
| package | version | issue | severity | reachable | fix | effort | owner |
```

## Stops

- A command would change files, install or run project code: ask first, or print it for the user to run.
- A lockfile is missing: do not create one. Report it.
- Signs that a package is malicious or was taken over: stop the survey and report it as an incident.

## Done means

- Every manifest found is covered or listed as not run.
- Every row names the resolved version and a reachability answer.
- The manifests and lockfiles are unchanged; check with a version-control status.

## Failure modes

- Calling every advisory urgent, or reading "outdated" as "unsafe".
- Listing a transitive problem without the path that brings it in.
- Reporting clean for a check that never ran.
- Using the auditor's automatic fix option "while there".
- Pasting private package names or registry addresses into public searches.
