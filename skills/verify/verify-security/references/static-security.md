# Static security and secret scanning

Shared rules: [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- Any code change on a security-relevant path.
- Secrets, keys or config files changed.
- Before shipping.

## Skip when

- The diff is docs only and no config or code changed.

## Steps

1. Repo config first: `.semgrep.yml` or `.semgrep/`, `.gitleaks.toml`, `[tool.bandit]` in `pyproject.toml` or `.bandit`, gosec flags in CI, existing ignore files. Use the repo's rules and ignores as they are.
2. Probe availability: `<tool> --version`. Missing: report "not run: tool absent" and go on; when the user already asked for the download, pin the version. Never add a tool, dependency or config to the repo on your own. Npx, uvx or docker are fine only for tools already pinned in the repo lockfile or config, or images already present locally; any download (first npx or uvx fetch, docker pull, browser install) is skipped and reported, unless the user already asked for it.
3. Pick by language (flags not verified here; probe `--help` first):
   - Any language: Semgrep OSS rules. The CLI is LGPL; Pro rules are closed, so do not assume them. Unverified tool names: probe at runtime.
   - Python: Bandit.
   - Go: gosec.
   - Rust: cargo-audit (advisories; see dependency-review).
   - Never default to CodeQL CLI: its licence limits private-repo use.
4. Scan only the changed files first, then the full repo if the change is wide.
5. Secret scan: use the repo's scanner (gitleaks or similar) if configured; else run the scaffold script below on tracked and untracked files.
6. The scaffold scans the working tree only. Use gitleaks on history if it is available.
7. Triage each finding: real, false positive with a reason, or user-accepted.

## Trust check

- The tool reports a non-zero file count that matches the changed files.
- Plant one known-bad sample in a temp dir and confirm the tool flags it before trusting a clean run.
- Ignore files did not grow in this diff without a reason per entry.

## Exit criteria

- No open high or critical finding without a user decision.
- No secret in tracked or untracked files; any found secret is reported for rotation, not just deleted.

## Evidence to report

Tool, version, command, exit code, files scanned, counts by severity and rule id. For secrets: rule name, file and line only. Never the value, never a partial value.

## Anti-patterns

- Disabling a rule or adding `nosec` / `nosemgrep` to pass.
- Raising a baseline file to hide new findings.
- Adding a .gitleaksignore entry without the user's explicit decision.
- Lowering --audit-level or the CI gate.
- Pasting a found secret into a report, issue, commit message or chat.
- Removing a committed secret and calling it fixed: history still holds it; it must be rotated.

## Scaffold

**Ran:** `node scan-secrets.mjs` (Node 26, temp git repo with app.js, config.js, clean.js and a binary bin.dat)
**Result:** `app.js:1 generic-assignment`, `config.js:1 aws-access-key-id`, `files=4 hits=2`, exit 1; binary file skipped; no values printed
**Trust check:** planted two fake keys → both flagged, exit 1; the clean file gave no hit; run outside a git repo → scanner error, exit 2. Semgrep, Bandit, gosec, gitleaks: tool absent. Unverified tool names: probe at runtime.

```js
// scan-secrets.mjs: prints file:line and rule name only, never the value.
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
process.on("uncaughtException", (e) => { console.error(`scanner error: ${e.code ?? "unknown"}`); process.exit(2); });
const RULES = [
  ["aws-access-key-id", /\bAKIA[0-9A-Z]{16}\b/],
  ["github-token", /\bgh[pousr]_[A-Za-z0-9]{36,}\b/],
  ["private-key-block", /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ["generic-assignment", /(?:secret|token|passw(?:or)?d|api[_-]?key)\s*[:=]\s*["'][^"'\s]{12,}["']/i],
];
const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard"], { encoding: "utf8" })
  .split("\n").filter(Boolean);
let hits = 0;
for (const f of files) {
  if (!existsSync(f)) continue; // deleted but still listed
  const buf = readFileSync(f);
  if (buf.includes(0)) continue; // binary
  buf.toString("utf8").split("\n").forEach((line, i) => {
    for (const [name, re] of RULES) if (re.test(line)) { hits++; console.log(`${f}:${i + 1} ${name}`); }
  });
}
console.log(`files=${files.length} hits=${hits}`);
process.exit(hits ? 1 : 0); // 1 = hits; 2 = scanner error (handler above)
```
