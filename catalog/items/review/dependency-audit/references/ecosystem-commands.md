# Read-only checks by ecosystem

Read when: you choose the commands for a dependency audit.

Adapt these and check the flags against the installed version.

## Any ecosystem

- Lockfile matches manifest: compare each declared range with the resolved version, and look for a declared package that is missing from the lockfile or the reverse.
- Unused, undeclared and licence checks usually need an added tool. Use one that is already installed; otherwise search the imports and read the licence field of the installed packages, or record "not run".

## JavaScript (npm)

```text
npm outdated
npm audit --json
npm ls --all
npm explain <package>
```

- npm audit sends package names and versions to the registry.
- Its audit-level option only changes when the command fails; the report is not filtered.
- Its fix subcommand runs a full install. Leave it out.
- Install scripts: look for hasInstallScript entries in package-lock.json.

## Python

```text
pip list --outdated
pip-audit
```

- Plain pip-audit checks the current environment, so run it inside the project's one.
- With a requirements file (the -r option) it resolves like pip install and can run package code. Its own documentation says not to audit what you would not install.

## Rust

```text
cargo tree --locked --duplicates
cargo tree --locked --invert <package>
cargo audit
cargo outdated
```

- Run cargo commands only in a project you trust: cargo can execute code from the project it runs in.
- For an untrusted project, run cargo audit with --file <path to Cargo.lock> from a folder outside the project, and record the other cargo checks as not run.
- An error from --locked means the lockfile is missing or stale. Report it; do not drop the flag.
- cargo audit and cargo outdated are added tools.
- With no Cargo.lock, cargo audit runs a cargo update to make one, which writes a file and may execute project code. Check the lockfile exists first.

## Containers and everything else

- Base images: record the digest; scan with an image scanner if one is present.
- CI actions, vendored folders, bundled runtimes: read the pinned version and compare it with the project's advisories.
- No equivalent tool: record "not run" and why.
