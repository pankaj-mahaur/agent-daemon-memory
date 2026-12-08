# Dependency review

Shared rules: [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- A package was added, removed or bumped.
- A lockfile changed.
- Before shipping, as a routine check.

## Skip when

- No manifest or lockfile changed and a green audit for this lockfile is already in the evidence log.

## Steps

1. Repo config first: lockfile type, audit settings (`.npmrc` `audit-level`, `pip-audit` options in CI, `audit.toml` for cargo-audit), any allow or ignore list.
2. Probe the auditor for the ecosystem (`--version`, then `--help`; flags not verified here):
   - npm: `npm audit` (`--json` for counts, `--audit-level=high` to gate).
   - Python: `pip-audit`.
   - Rust: `cargo audit`.
   - Go: `govulncheck` if present.
3. For each new direct dependency, also check: is it maintained, is the name a likely typosquat, does it run install scripts, is the licence acceptable.
4. Prefer the smallest fix: patch bump, then minor; a major bump needs the test suite green.
5. No fix available: record it and ask the user to accept or replace.

## Trust check

- The auditor read the real lockfile (counts of packages > 0).
- Network failures are not "0 vulnerabilities". An audit that could not reach its database did not run.

## Exit criteria

- No high or critical advisory open without a user decision.
- New direct dependencies checked for maintenance, name and install scripts.

## Evidence

Auditor and version, lockfile path, exit code, counts by severity, advisory ids (public ids only).

## Anti-patterns

- `npm audit fix --force` without reading the major bumps it makes.
- Adding an advisory to an ignore list with no reason or expiry.
- Treating an offline or failed audit as clean.

## Scaffold

Ran in a temp dir: `package.json` pinning `minimist@1.2.0`, `npm install --package-lock-only --ignore-scripts`, then `npm audit --json`. Result: `{"critical":1,"total":1}`; `npm audit --audit-level=high` exit 1. pip-audit: not run, tool absent. cargo-audit: not run, tool absent.
