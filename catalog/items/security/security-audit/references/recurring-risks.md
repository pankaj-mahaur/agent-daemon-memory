# Recurring risks

Read when: going through the risk list of an audit. Each line is a thing to confirm or rule out.

## Access

- Client gate with no matching server check.
- Role or enum names that differ between layers.
- Missing object-level check: another user's id is accepted.
- Mass assignment: the client can set role, owner, price or status fields.
- Admin or sensitive actions leave no audit trail.

## Requests and sessions

- State-changing routes that trust a cookie with no CSRF token or origin check. The httpOnly flag does not stop cross-site requests.
- Cross-origin rules that reflect the request origin and also allow credentials.
- Sign-in, registration, password reset, token refresh and identity callbacks with no rate limit; external sign-in with no domain or account restriction where one is intended.
- Open redirect in a sign-in or return parameter.
- Tokens kept in browser storage that scripts can read.
- A request helper that swallows 401 or 403, so refusals are invisible to user and logs.

## Input and output

- A server fetches a user-supplied URL (server-side request forgery).
- Exported spreadsheet cells that start with `=`, `+`, `-` or `@` run as formulas. Prefix them with a single quote.
- File upload with no control of type, size, name or serving location.
- Incoming webhooks accepted without signature verification.
- Expensive endpoints with no throttle.

## Leaks

- Secrets, database addresses or internal service addresses in the client bundle.
- Secrets or personal data in logs and error responses.
