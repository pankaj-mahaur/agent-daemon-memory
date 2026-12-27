# Next.js and Node add-on

Read when: the app is Next.js on Node.

| Setting or trap | Fail | Pass | Prove it |
|---|---|---|---|
| Server actions and route handlers | input trusted | schema validation; each is a public endpoint | bad input. Handler: call it, expect 400. Action: replay its POST from the browser network panel, expect a validation error or refusal, no data and no write, whatever the status |
| User identity | id read from the request body | taken from the session | send another user's id |
| Guard placement | only in middleware (renamed `proxy` in 16) | checked inside every handler and action; framework patched, since this layer has had a bypass flaw | no session, then the wrong role. Handler: expect 401, then 403. Action: replay its POST, expect refusal, no data and no write, whatever the status |
| Matcher changes | a moved action silently loses coverage | coverage does not depend on the matcher | tests per action |
| Cookie writes in custom handlers | no CSRF defence | origin check or token | cross-origin request is refused |
| Session storage | token in local storage | HttpOnly, Secure, SameSite Lax or Strict cookie | browser storage and cookie panel |
| `NEXT_PUBLIC_` variables | hold secrets | public values only; server-only modules marked as such | search the build output for key patterns |
| `dangerouslySetInnerHTML` | raw user HTML | sanitiser with a short allow list | submit markup with an event handler |
| Content security policy | `unsafe-eval` or `unsafe-inline` in production | nonce-based | response header |
| Rate limits | in-memory counter across many instances | shared store; stricter on login and costly calls | exceed it, expect 429 |
| Outbound fetch of a user URL | any address | allow list | request an internal address |
| Errors | stack trace to client | generic message, detail in server logs | force an error on a production build |
