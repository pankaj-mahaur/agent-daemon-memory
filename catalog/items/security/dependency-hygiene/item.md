---
name: dependency-hygiene
description: "Use when choosing, adding, pinning, upgrading or removing a package, or gating CI on advisories. Checks before you add, upgrades one at a time, reads the lockfile diff and fails CI on serious ones."
---
# Dependency hygiene

## When to use

- Picking, adding, pinning, upgrading or removing a package, or making CI fail on serious advisories.

## Not for

- A read-only survey of what the project already depends on, ranked by risk: use <<item:dependency-audit>>. This one changes packages and gates CI.
- A published advisory: hand it to <<item:security-advisory-triage>> with the package, installed version and where it is used.
- Deep licence questions, or large batched upgrade campaigns.

## Steps

1. Ask first whether you can write it in about 30 minutes with no lasting upkeep. If yes, write it. Not for cryptography, compression, image processing, complex parsers or native platform code.
2. Evaluate before adding:

| Look at | Good | Stop and think |
|---|---|---|
| Maintenance | commits in the last 6 months, issues answered, more than one maintainer | nothing for 2 years, unless it is finished and small |
| Weight | few transitive packages | a large tree for a small job |
| Licence | MIT, BSD, ISC, Apache (keep its notice) | GPL, AGPL (reaches network use), LGPL, SSPL, per-file MPL; no licence means no rights |
| Security record | advisories fixed fast | slow fixes or repeated incidents |
| API | breaks only in majors | breaks in minors |

Fonts, images and docs carry licences too.

3. Add it: check the exact name and publisher on the registry, then add or upgrade with install scripts off (setting: the ecosystem file under step 7). Read the lockfile diff, then allow scripts by name only for the packages that need a build step. Where scripts cannot be turned off, read what they run before you install or build. Commit the lockfile, never use `*` or `latest`. Pin runtime dependencies exact or patch-only (exact for database drivers and the like), give dev tools a minor range, and give a library's peer dependencies a wide one. CI installs from the lockfile without rewriting it.
4. Upgrade on a cadence (default: security weekly, minor monthly, major quarterly). Read the changelog even for patches. One dependency per commit, then unit, integration and build checks. Try drivers, the web framework and auth on a staging copy. A major gets its own branch and its migration guide, applied in steps.
5. Bad upgrade: revert at once, pin the old version, note why with the upstream issue link, report it.
6. Read the lockfile diff: new transitive packages, changed hashes or sources, new install scripts.
7. Audit against the live advisory database and fail CI on high or critical. Do not apply forced fixes blindly: they can cross major versions. Commands per ecosystem: `references/npm.md`, `references/python.md`, `references/go.md`.

| Other | Lockfile | Audit | Note |
|---|---|---|---|
| Cargo | `Cargo.lock` | `cargo audit` (installed separately) | build scripts run code |
| Bundler | `Gemfile.lock` | `bundle-audit check --update` (the `bundler-audit` gem) | |

8. Remove: find every use, delete imports, drop it from the manifest, prune the lockfile, delete leftover plugin or loader config, run tests.

## Stops

- A package with no licence, or a name that almost matches a popular one: stop and ask.
- An advisory applies to you: stop upgrading blind and hand it over as above.

## Done means

- Lockfile committed, audit result stated (including what did not run), tests pass, one change per commit.

## Failure modes

| Trap | Answer |
|---|---|
| Many upgrades at once | the failure cannot be traced; split them |
| Only unit tests run | run integration and build too |
| Copies outside the package manager (vendored folders, base images, CI runners) | the audit misses them; list them |
| Floating container tag already cached | the old image stays; pin a digest |
| Taken-over maintainer account | hashes in the lockfile, review before upgrading, wait a little on brand-new releases |
| Public package shadowing a private name | scoped names or a pinned private registry |
| Install scripts | off by default, allow by name; packages with a build step break until allowed |
| Publishing your own package | trusted publishing and provenance, not long-lived tokens |
