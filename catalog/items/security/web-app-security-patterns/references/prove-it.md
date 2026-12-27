# Prove it

Read when: a pattern applies and you need the request that shows it holds. Use a test system.

| No. | Send | Expected |
|---|---|---|
| 1 | callback with missing or wrong state | no session |
| 2 | an array or decimal where an id belongs | client error, no write |
| 3 | lookup value shared by two records | refusal, neither touched |
| 4 | another user's id | denied or not found, no change |
| 5 | the direct handler with a stale session, wrong role or no token | refused |
| 6 | a guarded page while a dependency is broken, signed out | refusal or error status, no content |
| 7 | each real form, after enforcement | still succeeds; a post without token fails |
| 8 | both steps for a known and an unknown account | same replies and status |
| 9 | one guess each across many accounts | slowed, challenged or blocked by source, while a normal user still signs in |
| 10 | fill one bucket | other clients and endpoints still work |
| 11 | a burst at the paid endpoint | stops at the limit |
| 12 | a refund on a zero counter | value changes as intended or errors aloud |
| 13 | input that only looks valid after cleaning | rejected |
| 14 | a hostile value in the exempted field | rejected |
| 15 | markup in the weaker field | rejected or rendered as text |
| 16 | redirect to an outside address | ignored or refused |
| 17 | extra role, owner or price fields | unchanged in storage |
| 18 | the same token twice, also at the same moment | exactly one success |
| 19 | altered body, old timestamp, repeated event | rejected, rejected, no second effect |
| 20 | a failing secret test | output shows no secret |
| 21 | the allowed user on every listed handler | succeeds; a new handler appears in the list |
| 22 | hostile text, then nonsense text | same result |
| 23 | parallel requests with separate sessions, on a disposable copy with the protection removed | test fails |
