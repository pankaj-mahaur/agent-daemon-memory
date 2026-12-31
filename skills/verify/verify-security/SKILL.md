---
name: verify-security
description: "Use when there is an auth, session or permissions change, a new endpoint or trust boundary, input parsing or file upload, secrets handling, a dependency added, or before shipping security-relevant code. Checks the change for security bugs with a threat model, static and secret scans, dependency review, local-only dynamic scans and a failing-first test for each fixed vulnerability."
when_to_use: "Triggers: login, token, cookie, role, ACL, CORS, CSRF, new route or webhook, parser, deserializer, upload, path or shell input, .env or key handling, new package or lockfile change, 'is this secure', 'security check', 'before release'. Skip for pure docs, styling or test-only edits with no new input path."
disable-model-invocation: true
user-invocable: false
---

# verify-security

## Safety rules (read first, always apply)

- Never scan, probe or attack a system you do not own. Third-party sites, shared services and production are out of scope, always.
- Dynamic scans run against localhost only. Any other host is skipped and reported, unless the user's own request names that exact URL as a target they own. Never production, never a third-party host.
- Never exfiltrate data. Nothing found leaves the machine.
- Never use found credentials, not even to "confirm" them. Report the file and line; the owner rotates.
- Evidence never holds a secret value. Record rule name, file and line, counts and exit codes.
- Never read production credentials or production .env files. For staging, use only credentials the user provides for this run.
- Never add a tool, dependency, config or download on your own. npx, uvx or docker only for tools pinned in the repo or images already present locally; any download is skipped and reported, unless the user already asked for it; pin the version or digest then.
- Any new ignore, nosec, nosemgrep, .gitleaksignore or --ignore-vuln entry, or a change to an audit level or CI gate, needs the user's explicit decision and is listed in the evidence.

If a step would break a rule, skip that step, report it as not run, and go on.

## When

- Auth, session, role or permission code changed.
- A new endpoint, webhook, queue consumer or other trust boundary.
- Input parsing, deserialization, file upload, path or shell building.
- Secrets or keys added, moved or read in a new place.
- A dependency was added or its version changed.
- Before shipping any of the above.

## Skip when

- The diff is docs, styling or tests only and adds no input path.
- The same commit already has a green security run in the evidence log.

## Steps

1. Read repo config first: existing security CI jobs, `.semgrep.yml`, `.gitleaks.toml`, `bandit` config in `pyproject.toml`, audit settings, SECURITY.md. Use what the repo already runs before adding anything.
2. If the verification engine is installed (`<plugin>/server/verify.mjs` in the Claude Code plugin, where `<plugin>` is the folder this file's `skills/` is in: you read it as `<plugin>/skills/verify-security/SKILL.md`; `dist/bin/verify.mjs` in the installed npm package), plan and run through it (`node <engine>/verify.mjs run`) so one permission covers the run and evidence is written the standard way. If it is absent, run the same commands by hand and keep evidence per [_evidence.md](../verify-tests/references/_evidence.md).
3. Pick techniques by the change:

| Change | Reference |
|---|---|
| New boundary, auth, data flow | [threat-modeling](references/threat-modeling.md) |
| Any code change | [static-security](references/static-security.md) |
| Dependency or lockfile change | [dependency-review](references/dependency-review.md) |
| Web service running on localhost | [penetration](references/penetration.md) |
| A vulnerability was fixed | [security-regression](references/security-regression.md) |

4. Probe each tool before use (`<tool> --version`, `--help`). Missing tool: report "not run: tool absent" and go on; never fake a result, and never add a tool, dependency or config on your own (npx, uvx or docker are fine only for tools already pinned in the repo lockfile or config, or images already present locally; any download (first npx or uvx fetch, docker pull, browser install) is skipped and reported, unless the user already asked for it).
5. Triage every finding: real, false positive (with reason), or accepted risk (user decides).
6. Fixed findings get a failing-first test (security-regression).

Shared rules: [_core.md](../verify-tests/references/_core.md) and [_evidence.md](../verify-tests/references/_evidence.md) (the scaffold format is _core.md section 7).

## Trust check

- Did the scanner actually scan the changed files? Check the file count it reports.
- A zero-finding run on a tool that found nothing on a planted sample is suspect; see each reference's scaffold.
- No rule was disabled and no baseline was raised to get green.

## Exit criteria

- Every applicable reference ran, or is marked "not run" with a reason.
- No open high or critical finding without a user decision.
- Each fixed vulnerability has a test that failed before the fix and passes after.

## Evidence to report

Per technique: tool and version, command (secrets scrubbed), exit code, files scanned, counts by severity, duration. Never raw output, never a secret value.

## Anti-patterns

- Scanning production or any host you do not own.
- Disabling rules, adding blanket ignores or raising a baseline to pass.
- Copying a found secret into a report, commit, issue or chat.
- Calling a run "clean" when the tool was missing or scanned zero files.

## Scaffold

See each reference. The secret-scan script in [static-security](references/static-security.md) was run on a temp repo with two planted fake keys: 2 hits, exit 1, no values printed.
