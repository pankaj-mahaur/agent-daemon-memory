---
name: security-audit
description: "Use when auditing who can do and see what in a web app: map the layers, compare intended with enforced roles, rank findings by how they can be exploited, and report before fixing."
---
# Security audit

Find where the server allows more than intended. The first phase only reads and ends in a report. Fixing is a second phase that starts after the user approves.

## When to use

- Auditing roles, permissions or trust boundaries of a web app.
- Asking whether an endpoint is safe for a low-privilege or anonymous user.
- Checking that client and server role checks agree.

## Not for

- Several reviewers looking at one change. Run a change review instead.
- Deciding whether a published advisory affects this project.
- A threat model for a feature that is not built yet.

## Steps

1. Ask for the scope if it is missing: which app, which layers, licence check or not. Read earlier audits and accepted risks, and mark known items as known.
2. Map the boundary before reading handler code: browser, proxy or web server, backend API, database, cache, background workers. At each crossing write where identity is checked, where permission is checked and where input is validated. A crossing with none is your first lead.
3. Client and proxy side: what proxy routes forward (headers, cookies, paths); sign-in, sign-out, token refresh and identity callbacks; what the shared request helper does on 401 and 403; route guards and role helpers.
4. Server side: every endpoint, including those no screen calls. For each record the permission check and the object check: can user A read or change the record of user B by changing an id?
5. Write a table of role against action with two columns, intended and enforced. A client check is convenience only. Compare role and enum strings letter by letter across layers: `admins` on one side and `admin` on the other makes a comparison always false, which silently closes a gate or opens one written as "not equal".
6. Run the recurring risks and the places to look.

| File | Read when: |
|---|---|
| references/recurring-risks.md | going through the risk list in step 6 |
| references/where-to-look.md | locating routes, guards and secrets in an unfamiliar codebase |

7. Verify refusals with test accounts: anonymous, lowest role, and a second user of the same role. An admin account never exercises a refusal. Ask the user for these accounts; the audit creates none before the report. Test write and delete refusals only outside production, on throwaway records owned by test accounts, because a missing check makes the request really change data. In production, confirm them from the code or ask first.
8. Triage each candidate: who can reach it, how, with what effect. Drop or downgrade what nobody can reach.
9. Report, ordered by exploitability and data impact, then wait. For each finding:
   - severity: critical, high, medium or low
   - the exploit or failure path, step by step
   - affected role and data
   - file and line
   - the smallest fix that closes it
   - the check that proves it: a request with the expected status, a test, or a manual step

   Add the role table and a "not audited" line that says what was left out and why.
10. Licence check, only when asked: list licences of dependencies, fonts, images and text, give an attribution list and a draft notice. Mark unknown as unknown, never as permissive.
11. After approval, fix, then run each finding's check.

## Stops

- Send requests only to systems you own or that are authorised to test, preferably outside production.
- Stop and tell the user at once if real user data or a live secret is exposed. Do not copy the value into notes.
- Change no code, configuration or account before the report is accepted.

## Done means

- The boundary map and the role table exist.
- Every finding has all its fields, and unaudited areas are named.
- Nothing changed before approval; approved fixes have passed their checks.
- Lessons worth keeping go to wrap-up.

## Failure modes

- Reading only the client and concluding the app is protected.
- Rating a theoretical issue with no reachable path as high.
- Testing one endpoint of a resource and assuming its list, export and update siblings match.
