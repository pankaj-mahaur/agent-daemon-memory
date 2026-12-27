---
name: ci-security-gates
description: "Use when CI should stop a committed access token or a vulnerable dependency at merge time, or to roll out scanning gradually on old code: what blocks, plus GitHub Actions snippets to adapt."
---
# CI security gates

Read when: you are adding or tuning security checks in a pipeline.

Snippets here are to read and adapt. Find the existing workflow files first and show the change before writing it.

## Policy

| Severity | Gate |
|---|---|
| critical, high | block the merge |
| medium | warn |
| low | log |

A real secret counts as critical whatever the tool calls it. Rotate it; removing the line leaves it in history.

A gate only blocks if the check is **required** in branch rules. A red optional check is a suggestion.

## Secrets

GitHub secret scanning covers the whole Git history on all branches and runs free on public repositories; private ones need a paid add-on. Push protection stops a secret before it lands, is off by default for repositories, and by default lets anyone with write access bypass it with a reason. Review those bypasses.

Neither one blocks a merge, so add a job that does. This one runs gitleaks on the runner over the pull request's commits and exits 1 on a finding:

```yaml
on: [pull_request]
permissions:
  contents: read
jobs:
  secret-scan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@FULL_COMMIT_SHA
        with:
          fetch-depth: 0
      - run: |
          BASE=$(jq -r .pull_request.base.sha "$GITHUB_EVENT_PATH")
          HEAD=$(jq -r .pull_request.head.sha "$GITHUB_EVENT_PATH")
          docker run --rm -v "$PWD:/repo" ghcr.io/gitleaks/gitleaks@sha256:IMAGE_DIGEST \
            git --redact --log-opts="$BASE..$HEAD" /repo
```

Check the flags in the gitleaks readme, pin the image by digest and mark the job required. Full checkout depth is needed to read the commit range. Try it on a branch with a dummy value it should catch. A pull request can edit the scanner's config or ignore file, so review changes to those.

## Dependencies

Dependency review shows what a pull request adds and fails on known-vulnerable versions. It is free on public repositories, needs a paid licence on private ones, and needs the dependency graph on. The action calls medium `moderate`, and its default threshold is `low`, so set it:

```yaml
on: [pull_request]
permissions:
  contents: read
jobs:
  dependency-review:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@FULL_COMMIT_SHA
      - uses: actions/dependency-review-action@FULL_COMMIT_SHA
        with:
          fail-on-severity: high
```

Where dependency names must not leave the runner, OSV-Scanner can scan against a downloaded database:

```text
osv-scanner --offline-vulnerabilities --download-offline-databases --no-resolve -r .
osv-scanner --offline -r .
```

`-r` searches subdirectories; check that the list of scanned files includes every lock file. The first line fetches the database; the second makes no network calls. It does not apply the severity table for you, so decide how its findings are triaged.

## Static analysis

Code scanning runs on events or a schedule and accepts SARIF from other tools. Private repositories need a paid licence. To block on severity, add a code scanning rule to a ruleset and set the threshold there. Enabling the rule does not enable scanning.

## Response headers

MDN HTTP Observatory has a command line scanner and a JSON API. It needs a deployed host, so run it after a preview deploy, against hosts you own.

```text
npx @mdn/mdn-http-observatory HOST
```

It grades rather than assigns severity. Record the current score and fail on a drop. The public API returns a cached result for repeat scans within about a minute.

## Pipeline hygiene

- Pin every action to a full commit SHA taken from the action's own repository.
- Give the workflow token read access, and raise it per job only where needed.
- Avoid `pull_request_target`; never check out untrusted pull request code under it.
- Pass pull request titles and branch names to scripts through environment variables.

## Rollout

On an old codebase, start in warn mode, triage the backlog, then block new findings. Each accepted finding gets a reason and a review date.

## Sources

```print
https://docs.github.com/en/actions/reference/security/secure-use
https://docs.github.com/en/code-security/concepts/supply-chain-security/dependency-review
https://google.github.io/osv-scanner/usage/offline-mode/
```
