---
name: verification-traps
description: "Use when all checks are green and you are about to ship, drop or delete, but do not trust it: one line for each way a pass never tested the real thing, with where to read more."
---
# False green index

Read when: a release, schema change or removal rests on a green result.

Run the check for every line the change can reach. A tick without a run counts for nothing. If everything fails at once, suspect the harness first.

- **status-only:** error text can arrive as success; count a marker in a non-empty body.
- **no-control:** nothing to compare against; probe one target that must not change.
- **stale-server:** an old process replies; confirm build identity on each probe.
- **pipe-exit:** a pipe hides failure; read the check's own exit code.
- **seed-missing:** no rows got in; assert fixtures exist before querying.
- **one-source:** the gate measures itself; take expected values from elsewhere.
- **cannot-fail:** it only prints; break the target once, on a copy, and demand red.
- **only-caller:** only tests call it; find the production caller.
- **write-result:** quiet coercion or zero rows; read back.
- **exists-no-convert:** creation skipped, old shape kept; inspect the definition.
- **migrate-once:** on a copy, run twice and compare row differences; live, take a sized backup first and put schema before code.
- **guard-body:** the refusal still leaks content; read the body, also with no session.
- **emitted-not-enforced:** a token is issued but not required; omit it and expect refusal.
- **fix-worse:** casting turns junk into a real id; validate the shape first.
- **live-reprobe:** repeat markers and control on the live site, compare sizes, look for leftover files.

This is not the whole set. Open the list for your area:

| Area | List |
|---|---|
| Checks that cannot fail | <<item:checks-that-can-lie>> |
| Requests, counts, screenshots | <<item:traps-probing-and-measuring>> |
| Data and migrations | <<item:traps-data-and-migrations>> |
| Security | <<item:traps-security-verification>> |
| Screen and video | <<item:traps-ui-and-media>> |
| Release state | <<item:deploy-safely>> |
| Pipelines | <<item:traps-ci-and-pipelines>> |
