# Threat modeling

Shared rules: [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- A new trust boundary: endpoint, webhook, queue, file input, third-party callback.
- Auth, session or permission logic changed.
- New sensitive data is stored or sent somewhere new.

## Skip when

- The change adds no data flow and touches no boundary (rename, refactor with same behavior).
- A current model in the repo already covers this flow; update it instead of starting over.

## Steps

Follow the four OWASP questions, then STRIDE per element.

1. Repo config first: look for an existing model (threat-model.md, `docs/security/`, `tm.py`). Extend it.
2. What are we working on? Write a short data-flow summary: actors, processes, data stores, flows, and where each trust boundary sits.
3. What can go wrong? For each element crossing a boundary, walk STRIDE: Spoofing, Tampering, Repudiation, Information disclosure, Denial of service, Elevation of privilege.
4. What are we going to do about it? One mitigation per threat, or "accepted" with the user's decision.
5. Did we do a good job? Link every mitigation to a test or check that proves it. A mitigation with no test is a gap.
6. Optional: pytm (VERIFIED: model in `tm.py`, `--dfd` for a diagram, `--report` for a report). Only if the repo already uses it or the user wants it.

Output order: DFD summary, threats table, mitigations, test links.

## Trust check

- Every boundary in the summary has at least one STRIDE row.
- Every mitigation row names a real test path or check that exists.
- Threats come from the code, not a generic list pasted in.

## Exit criteria

- No threat left without a mitigation or an explicit user-accepted risk.
- Test links resolve to files in the repo.

## Evidence to report

Model file path, counts of threats by STRIDE letter, count mitigated, count with tests, count accepted.

## Anti-patterns

- A generic STRIDE table that never names this app's flows.
- Mitigations with no test ("we validate input").
- Writing real hostnames, keys or user data into the model.

## Scaffold

**Not run:** needs a human or infra (a threat model is reviewed by people; there is no command to run)
**Validated:** filled for a tiny sample upload app in a temp dir; every one of the 6 STRIDE rows names a boundary from the DFD summary and a test path; removing a test path leaves a row the trust check flags as a gap.

```markdown
### DFD summary
Browser -> [boundary: internet] -> API (POST /upload, session cookie) -> disk /srv/up
API -> [boundary: process] -> SQLite (file metadata)

### Threats
| # | Element | STRIDE | Threat | Mitigation | Test |
|---|---|---|---|---|---|
| 1 | POST /upload | S | Upload without a valid session | Session check before handler | test/upload-auth.test.mjs |
| 2 | file name | T | `../` in name writes outside /srv/up | resolve + prefix check with path.sep | test/safe-path.test.mjs |
| 3 | API logs | R | No record of who uploaded | Log user id + file id | test/upload-log.test.mjs |
| 4 | GET /files/:id | I | Read another user's file | Owner check on read | test/file-acl.test.mjs |
| 5 | POST /upload | D | Huge body fills disk | Size limit 10 MB | test/upload-limit.test.mjs |
| 6 | metadata SQL | E | Injection via name | Parameterised queries | test/meta-sql.test.mjs |
```
