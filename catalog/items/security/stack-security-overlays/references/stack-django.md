# Django add-on

Read when: the app is Django.

First run `python manage.py check --deploy` under production settings and expect no warnings. It covers many of the settings rows, not the code rows.

| Setting or trap | Fail | Pass | Prove it |
|---|---|---|---|
| `DEBUG`, secret key | debug on, key in code | off; key from the environment, startup fails if missing | unset it and start locally |
| `ALLOWED_HOSTS` from a split variable | unset gives `['']` | empties filtered, fail if none left | start with it unset |
| Transport | no redirect, plain cookies | SSL redirect, secure session and CSRF cookies; HSTS starting small, subdomains and preload only when all are HTTPS | deploy check, response headers |
| Proxy ends TLS | redirect loop or trusted spoofed header | `SECURE_PROXY_SSL_HEADER` only if the proxy overwrites it; trusted CSRF origins include the scheme | send the header directly to the app |
| XSS filter settings | `SECURE_BROWSER_XSS_FILTER` added | left out (removed in 4.0) | search settings |
| User model | swapped after migrations | custom model before the first migration | first migration files |
| Passwords | SHA1 hashers listed, no validators | Argon2 first, PBKDF2 second; length, common and similarity validators | inspect a stored hash prefix |
| REST framework defaults | allow any | authenticated by default; throttles for anonymous, user, login and upload | call without a session |
| Object permissions | relied on for lists (they do not run) | queryset filtered by user | user A lists and sees no rows of B |
| Raw SQL (`raw`, `extra`, cursor) | formatted strings | parameter list | search these calls |
| Templates | `mark_safe` or the safe filter on user data | `format_html` (escapes its arguments, do not escape twice); `json_script` for script data | search, then submit markup |
| `csrf_exempt` | on session-authenticated views | only on webhooks that verify a signature | search the decorator |
| Uploads | trusts extension, served from app origin | size and type limits, separate origin, never executed | upload a renamed script |
| Content security policy | none or inline scripts allowed | Django 6.0 has `django.middleware.csp.ContentSecurityPolicyMiddleware` with `SECURE_CSP` and `SECURE_CSP_REPORT_ONLY`; older versions need a package. Start report-only | read the response header |
| Logging | no security logs, or secrets in logs | security and request loggers on; env file untracked | trigger a bad host request |
