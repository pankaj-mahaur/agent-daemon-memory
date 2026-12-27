# GitHub Actions notes

Read when: the pipeline under audit runs on GitHub Actions. Checked against GitHub's documentation on 2026-12-24.

## Skipped is not the same as absent

| Case | What a required check shows |
|---|---|
| job skipped by its own condition | success, so it does not block a merge |
| whole workflow skipped by a path, branch or commit-message filter | pending, so it blocks the merge |

So a wrong job condition lets untested work merge. A wrong workflow filter blocks the merge only when its check is required; when it is not, the tests are silently missing and the merge goes ahead. List the required checks first, then test conditions, and test filters for both required and other checks.

## Gate jobs

- A job that depends on others is skipped when one of them fails, and that skip can read as success.
- A final gate job therefore needs a condition that makes it run regardless, and a step that reads the result of each dependency and fails unless each is one you accept.
- Running regardless does not fail anything by itself. Read the script.
- Check the list of dependencies against the jobs in the file: a new job left out of the list is not gated.
