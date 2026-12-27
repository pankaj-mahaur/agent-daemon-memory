---
name: api-authz-test-matrix
description: "Use when writing authentication or authorisation tests for an API you own. Builds role and object matrices, lists the requests to send and the status each must return."
---
# API authorisation test matrix

Run every case against a local or staging system of your own, or one with a signed scope that is authorised to test.

## Build the lists from the code

- Endpoints: from the router or the handler files on disk. A hand-written list misses the forgotten handler, which is the one that matters.
- Roles: every role, plus signed-out.
- Users: at least two with the same role, each with their own records. One user per role can never show cross-user access.

## Two tables

| Table | Rows | Columns | Catches |
|---|---|---|---|
| Function level | endpoint and verb | roles | a low role reaching an admin action |
| Object level | resource and verb (read, list, update, delete) | own record, other user's record | changing an id to reach a stranger's data |

Each cell holds an expected status. A cell nobody has decided goes to a person who can decide it, not into code as a guess. Write one test per cell and see it fail once (break the guard on purpose in a local copy), then pass.

## Cases

| Group | Send | Expect |
|---|---|---|
| Token | none, expired, wrong audience or issuer, edited claim with the old signature, unsigned or switched algorithm | 401 |
| Other user's record | read, update, delete; list with filters | 403 or 404, record unchanged, absent from lists |
| Low role | each privileged action | 403, nothing changed |
| Allowed path | the rightful user or role | success |
| Protected fields | role, account id, price or verified flag in the body | value ignored in response and storage |
| Id shape | array, object or decimal where an integer is due | 400, no other row touched |
| Lookup key | a non-unique key matching two rows | refusal, not the first row |
| Bad input | wrong types, missing fields | 400 |

Pick 403 or 404 for hidden records once, and assert that one. Without the allowed-path row, a handler that refuses everyone passes the whole suite.

## Rate limits

- Send threshold plus one: for a limit of 100, request 101 gets 429.
- A second client or account is still served. One shared bucket that locks everyone out is a denial of service you built.
- Run a control request that shows the limiter caused the refusal.
- Test the per-identifier limit and the global limit separately.

## Browser and protocol cases

- CORS with credentials: a foreign origin must not be echoed in the allow-origin header together with allow-credentials.
- Cookie sessions: replay a state-changing request with no anti-forgery token, with another session's token, and with a foreign Origin. All refused, nothing changed.
- Sign-in callback: a browser that did not start the flow gets no session.
- Account enumeration: known and unknown accounts answer the same at every step, not only the first.
- GraphQL: introspection off in production, depth and complexity caps, batched and aliased queries counted against limits, field-level checks.
- UI role gates: call the server directly, and compare role strings on both sides. A plural or capital letter of drift skips the check silently.

## Traps that make tests lie

- A redirect or error that does not stop execution returns the right status and still sends the protected body. Assert on the body too.
- A guard placed after something that can fail may answer with a body and a success status. The guard runs first.
- Row-level database policies need the same two-user cases run through the database path.
- Concurrency tests that share one session serialise behind its lock and pass for the wrong reason. Use one session per thread and remove the lock once to see the test fail.
- To show injection is closed, compare with a control: hostile input must behave like nonsense input.
- Never print a token or secret in a test; assert on its length or a hash.

Payload lists are left to the public OWASP cheat sheets. Exact default statuses differ by framework: check its documentation.
