# Identity and boundary rows

Read when: the change touches sign-in, sessions, permissions, a write handler or a public endpoint.

Severity is the default. Skip a row only when its skip condition holds.

| Check | Failing | Passing | Find | Prove (must be refused or harmless) | Default | Skip when |
|---|---|---|---|---|---|---|
| Whole guard on every write | only "is signed in" | signed in, fresh session, role, anti-forgery | list write routes, compare with the guard helper | low-role and stale sessions write | High | handler writes nothing |
| Guard runs first | parsing or lookups before the guard | guard at the top | read handler order | signed out with broken input | Medium | nothing runs before it |
| Object check | id trusted from path, body or hidden field | server checks the record belongs to the caller | search handlers for request ids | second user sends first user's id | High | record is public by design |
| Function check | UI only hides the button | server checks the role | admin routes; compare role strings | call the route as a low role | High | no roles |
| Redirect stops | redirect, then the handler carries on | redirect, then return | see below | signed-out request, inspect body | High | nothing follows the redirect |
| Cookie flags | token in local storage | HttpOnly, Secure, SameSite cookie | search for storage writes and cookie setters | read cookie flags in the response | Medium | no browser sessions |
| Callback binding | callback alone creates a session | state held by the same browser | sign-in callback handlers | open a callback URL in a fresh browser | High | no external sign-in |
| CSRF | cookie auth with no token and no Origin check | token or Origin check | state-changing routes | foreign Origin, missing token | High | no cookie auth |
| CORS | wildcard or reflected origin with credentials | exact allow-list | CORS config | send a foreign Origin, read the headers | High | no credentials, public data |
| Rate limits | none, or one shared bucket | per identifier and global | public and auth routes | threshold plus one; a second user still served | Medium, High if each call costs money | internal only |
| Enumeration | different answers for unknown accounts | same answer at every step | sign-in, reset, sign-up | known and unknown address | Medium | accounts are public |
| Cast is not validation | cast, then use | check the shape, then convert | casts on request values | send an array or object | Medium | schema already enforced |
| Ambiguous lookup | take the first of many | refuse | lookups on non-unique keys | two matching rows | Medium | key is unique in the database |

Cookies: SameSite Lax by default. Strict for admin only, since it drops the cookie when a user arrives from an external link. Before enforcing an anti-forgery check, confirm that every form already sends the token.

Limits: SMS, email, geocoding and model calls are limited before launch. Trust a forwarded client address only when a configured proxy sets it.

## Redirect without halt

| Stack | What stops the handler |
|---|---|
| PHP | `exit` after the `header` call |
| Go | `return` after the redirect call |
| Express, Flask, Django | return the redirect |
| Rails | in a `before_action` it halts; inside an action, redirect and `return` |

Find: search for every redirect call and location header, then read the next statement on that path. A finding is any path where code runs on without the halt in the table.

Also look for a misspelled header name that never redirects. The status code looks right either way, so compare the body length with a control page: a redirect carries no protected content. Ship the missing stop alone first, then move the guard into one helper.

## Before you sign off this part

- Every write route was matched to the guard helper.
- Each refusal was sent, not assumed.
