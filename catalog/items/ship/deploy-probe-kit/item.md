---
name: deploy-probe-kit
description: "Use for a reusable set of curl checks run before and after a release: markers only the new version answers with, size limits, drift of server files from the last deploy and data invariants."
---
# Deploy probe kit

Outlines to fill in and run by hand, against hosts you own. Run the probe before the deploy, save it, run it after and compare. A bare 200 is never a pass.

## Fill in

- Per URL: expected status, a marker that must be present, strings that must be absent (error text, stack trace, maintenance page), maximum size for guarded pages and a minimum where a small error page could answer 200.
- Every exception has an expiry date.
- A marker meant to prove the new build must be absent in the before run.
- A response the cache served (cache status header says hit) is void. Probe again past the cache.
- Recheck a failure once before believing it: network blip or app still starting.
- Record the deployed commit at every deploy, for the drift check.
- Invariants are read-only queries with an expected relation: counts that must not drop, no orphan rows, required setting present, totals that match. No personal data in output.

For rendered pages use a headless browser as well: new console errors, failed or 5xx requests, missing heading, navigation or main action. A hidden tab pauses animation frames, so a stuck intro there may not be a site bug.

Starting thresholds, to tune: critical for a non-200, a new API 5xx, more than 3 new console errors or largest contentful paint over 4 s; warning for paint 500 ms slower than before, layout shift over 0.1 or response time over twice the baseline.

## Skeleton

Probe table:

```text
url | status | must have | must not have | min..max bytes | expires
```

One request, showing status, size, headers and body. File names carry the run (before or after) and the page, so the second run does not overwrite the first:

```text
curl -sS -D before-home.headers -o before-home.html [url]
head -n 1 before-home.headers
wc -c before-home.html
grep -cF -- "[marker]" before-home.html
grep -cF -- "[forbidden text]" before-home.html    # expected: 0
grep -i "cache" before-home.headers
```

Drift check, read-only. Hash the files of the deployed commit and of the server, then compare the lists. Both lists are written on your machine, outside the scanned tree, so nothing is added to the server:

```text
on a clean checkout of [deployed commit]:
  find . -type f -not -path "./.git/*" -not -path "*/node_modules/*" -not -path "./uploads/*" -not -path "./.cache/*" -not -name ".env*" -print0 | xargs -0 sha256sum | LC_ALL=C sort -k2 > ../repo.txt
from the same folder, for the server:
  ssh [host] 'cd [app root] && find . -type f -not -path "./.git/*" -not -path "*/node_modules/*" -not -path "./uploads/*" -not -path "./.cache/*" -not -name ".env*" -print0 | xargs -0 sha256sum | LC_ALL=C sort -k2' > ../server.txt
diff ../repo.txt ../server.txt
```

The exclusions are examples: list the runtime paths of this project (dependencies, uploads, caches, env files, build output) and use the same list on both sides. Classify the rest: server only, repository only, or edited on the server. Report only; delete and overwrite nothing. Drift before a deploy means stop and ask, because the deploy may wipe a hand fix.

Result:

```text
check | before | after | pass, warn, fail or void
Not checked:
Verdict:
```
