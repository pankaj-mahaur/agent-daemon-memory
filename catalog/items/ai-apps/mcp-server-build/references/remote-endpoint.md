# Remote endpoint over application data

Read when: the server is remote, or lets an agent change an application's own records.

- One validation path: tools call the same service functions as the application, each write inside one transaction. No second copy of the rules.
- No irreversible tool. Return a link where a person completes the action.
- Mark records an agent created, and let the agent change only those.
- Static personal tokens, if your hosts need them: random, prefixed so a leak is searchable, stored hashed, expiring, capped per user and revoked on password change. Where hosts support the protocol's authorization flow, check the current revision and prefer it.
- The token type is accepted only on the tool route. Prove it with a test that walks every other route with such a token.
- Throttle per token and per user, fail closed when the counter store is down, and keep a kill switch.
- A missing record and another user's record return identical error text.
- For each guard, remove it on a disposable copy and confirm a test fails. A guard with no failing test is untested.
