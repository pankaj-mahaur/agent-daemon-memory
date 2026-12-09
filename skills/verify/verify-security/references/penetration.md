# Penetration (dynamic scan, local only)

Shared rules: [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

**Local or staging targets you own, only. Get the user's OK for the exact URL per run on staging or any shared host; a session-wide OK counts only for localhost. Never a third-party host, never production.**

## When

- A web service or API changed and can be started locally.
- Headers, cookies, CORS, redirects or error pages changed.
- Before shipping a new public endpoint.

## Skip when

- No runnable HTTP service in the repo.
- The user has not approved the target. Ask; do not guess a URL.
- The only reachable target is production or someone else's host.

## Steps

1. Repo config first: existing ZAP rules file, nuclei templates (probe their paths at runtime), a `docker compose` file or start script for the app.
2. Check `docker image ls` for the ZAP image; if it is not present, pulling it is a download and needs the user's OK first.
3. Start the app locally (or use the staging URL the user approved for this run, with only credentials the user provides for this run). Confirm it answers on `localhost` or the approved host.
4. Ask the user: "Scan <URL> with a passive baseline scan?" Proceed only on yes. Ask again for every run against staging or a shared host.
5. ZAP baseline (VERIFIED): `docker run --rm -t ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t <url>`; `-c <rules file>` to set rule levels from the repo. It is passive: spider plus passive rules, no attacks. On Linux use `--network host` to reach a local port.
6. nuclei (flags not verified; probe `nuclei --help`): local target only, repo-chosen templates only, no intrusive tags without a second explicit OK.
7. Triage: real (fix + security-regression test), false positive (rule file entry with reason), or user-accepted.
8. Stop the scan container and the app when done.

## Trust check

- The scan reports URLs found on the target; zero URLs means it never reached the app.
- The target in the command matches the approved one exactly.

## Exit criteria

- No FAIL-level alert open without a user decision.
- Each real alert has a fix and a test, or an accepted-risk note.

## Evidence to report

Target (local host and port only), tool and image tag, exit code, counts of PASS / WARN / FAIL, alert rule ids. Never cookies, tokens or response bodies.

## Anti-patterns

- Scanning production, a client's site or any host you do not own.
- Running active or intrusive scans without a separate explicit OK.
- Lowering rules to IGNORE to make the run pass.
- Saving full HTML reports that contain session cookies into the repo.

## Scaffold

**Ran:** `docker run --rm --network host -t ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t http://127.0.0.1:18089` (Docker, our own throwaway Node server in a temp dir, stopped after)
**Result:** `FAIL-NEW: 0  WARN-NEW: 7  PASS: 61`, exit 2 (warnings: missing CSP header [10038], absent anti-CSRF tokens [10202])
**Trust check:** the test server sets no security headers on purpose → ZAP raised the header warnings, and alerts listed URLs from the target, so it reached the app. nuclei: tool absent. Unverified tool names: probe at runtime.

```js
// srv.mjs: throwaway local target, 127.0.0.1 only
import http from "node:http";
http.createServer((q, r) => { r.setHeader("content-type", "text/html"); r.end("<a href=/about>about</a>"); }).listen(18089, "127.0.0.1");
```
