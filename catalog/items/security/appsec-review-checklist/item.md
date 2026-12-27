---
name: appsec-review-checklist
description: "Use when security-reviewing a web or API change before merge or deploy. Rows for identity, input and config, each with the failing pattern, how to find it and the request that proves it."
---
# AppSec review checklist

Review only your own systems, or systems with a signed scope that are authorised to test. First draw the trust boundaries (browser, front proxy, API, database, workers), mark where identity, permission and validation happen, and list the inputs.

Run every proof request, and any start with a variable unset, only on a local or staging copy with test accounts and test data, never against a live system. A row that fails there can really write or change data.

Reading is not enough: send the refused request on that copy for every row you pass. Never probe anyone else's data.

## Rows

| Part | File |
|---|---|
| Identity, sessions, redirects, CSRF, CORS, limits | `references/identity.md` |
| Input, injection, files, output, browser policy | `references/input-output.md` |
| Data, errors, headers, defaults, logging | `references/data-config.md` |

Each row gives the check, the failing and passing pattern, how to find it, how to prove it, default severity and when to skip.

## Severity

Set it from the exploit path, the data touched and the privilege needed. Start from the row's default and write down why you moved it. Missing headers alone, demo or test code, and unsafe decoding that only a local file can reach are not high severity.

## The traps

- Widening a check to make a failing case pass.
- A new fail-closed global gate that turns a bug into an outage. Roll it out where you can watch it.
- Calling a key in browser code a leak before finding what protects it, or accepting it without looking at history.
- A search hit treated as a finding. Read the code path.

## Before you sign off

- Who can reach each new handler, and does it write anything shared?
- Is it authenticated, authorised per object and rate limited?
- Which refused requests did you actually send?
- Secrets reported by file and line only, never by value.

## Edition note

Label findings with OWASP Top 10:2025 (checked 2026-12-25). Categories run A01 to A10, and server-side request forgery now sits under A01 Broken Access Control, so reports numbered by the 2021 list need remapping.
