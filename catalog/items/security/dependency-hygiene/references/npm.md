# npm family

Read when: the project has a package lock file and `package.json`.

- Lockfile: `package-lock.json`. In CI install with `npm ci`, which does not rewrite it.
- Ranges: `~1.2.3` takes patches, `^1.2.3` takes minors and patches. The `save-exact` setting records exact versions.
- Audit:

```text
npm audit --audit-level=high
npm audit signatures
```

- `--audit-level` sets the exit code threshold; it does not filter the report.
- Adding the force flag to `npm audit fix` may install outside your ranges, including major versions.
- `ignore-scripts=true` stops install scripts. Newer versions also offer a per-package allow list and a minimum release age: check that your version has them.
