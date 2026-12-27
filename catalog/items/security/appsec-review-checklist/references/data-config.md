# Data and configuration rows

Read when: the change touches logging, errors, headers, settings, dependencies or backups.

| Check | Failing | Passing | Find | Prove | Default | Skip when |
|---|---|---|---|---|---|---|
| Secrets | in code, client bundle or history | in a secret store | the repository's scanner, built bundle | report file and line only | High | obvious placeholder |
| Sensitive logs | passwords, tokens, card or personal data logged | redacted | log calls near auth and payment | sign in with a test account, read the log | High | field is not sensitive |
| Errors | stack trace or query sent to the user | generic message, detail kept server side | error handlers, debug flags | force a server error | Medium | local only |
| Transport and headers | no HTTPS redirect, HSTS, nosniff or frame protection | all set | response headers | request over plain HTTP, read headers | Low, Medium for framed sign-in pages | not browser facing |
| Fail-open defaults | debug on, any host accepted, weak password hash, default allow, anti-forgery exemptions | closed defaults and a memory-hard hasher | production settings | start with a variable unset | High | not deployed |
| Failed auth visibility | nothing logged | logged and alerted | auth failure paths | fail a sign-in, find the record | Low | no sign-in |
| Client wrappers | 401 or 403 swallowed | error surfaced | HTTP client helpers | expire a session in the app | Medium | no such wrapper |
| Backups | readable by many | access limited and restore tried | storage and job config | read with a low-privilege account you own | High | no stored data |

Do not add the old browser XSS filter header: it is obsolete and can itself create problems. A frame-ancestors policy is preferred over the older frame header.

Dependencies: run the ecosystem's audit command; anything deeper is a separate job.

## Before you sign off this part

- Production settings were read, not only the development ones.
- No secret value appears in your notes.
