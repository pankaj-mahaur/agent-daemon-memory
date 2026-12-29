# Static analysis (including types)

Shared rules: [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- Every diff in a typed language or a repo with a type checker (tsc, mypy, pyright, `go vet`).
- The repo runs a static analyzer in CI (Semgrep, SpotBugs, staticcheck; probe the exact command at runtime).
- Changed files handle input, auth, files or SQL and an analyzer is configured.

## Skip when

- No type checker or analyzer is configured and the language has none built in.
- Only docs or generated files changed.

## Steps

1. Use the repo's command first: `typecheck`/`check` script, `tsconfig.json`, `mypy.ini`/`[tool.mypy]`, CI job.
2. Types per stack (probe `--help` at runtime unless marked):
   - TypeScript: `tsc --noEmit -p <tsconfig>`.
   - Python: mypy or pyright with the repo config.
   - Go: `go vet ./...`; Rust: `cargo check`.
3. Analyzers: run what the repo configures. Semgrep (LGPL CLI; config flags unverified — probe `--help`) on changed files. CodeQL is never a default: its CLI licence limits private-repo use without GitHub Advanced Security; run it only if the repo already does.
4. Baseline: run the same command on the base branch and diff the finding lists (file + rule + message), not just counts.

## Trust check

- No new findings vs baseline, matched by rule and location.
- Every new suppression in the diff (`any`, `# type: ignore`, `@ts-ignore`, `@ts-expect-error`, `nosemgrep`) is listed in the report for the user to see, with or without a reason.
- Strictness flags in the config are not lowered.

## Exit criteria

- Type check exits 0 (or only baseline errors remain) and the analyzer shows zero new findings.

## Evidence to report

- Commands, tool versions, new / fixed / baseline finding counts, the rule IDs of any new finding.

## Anti-patterns

- Casting to `any` or `unknown as T` to silence an error.
- Turning off `strict` or excluding the changed folder.
- Raising the baseline file to absorb new findings.
- Running CodeQL by default on a private repo (it is never a default).

## Scaffold

This run fetched typescript in a throwaway temp folder. In a user repo, use the pinned copy; don't fetch one unless the user asked for it.

**Ran:** `npx --yes -p typescript@5 tsc --noEmit --strict a.ts` (TypeScript 5 via npx, node v26.13.1, temp folder)
**Result:** `a.ts(1,7): error TS2322: Type 'string' is not assignable to type 'number'.`
**Trust check:** planted a string assigned to a `number` → TS2322, exit non-zero

```sh
printf 'const n: number = "x";\nexport {};\n' > a.ts
npx --yes -p typescript@5 tsc --noEmit --strict a.ts
```
