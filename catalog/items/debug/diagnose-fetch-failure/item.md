---
name: diagnose-fetch-failure
description: "Use when a browser shows a CORS block, ERR_FAILED or a network error on a request to your API. Finds whether the server is down, crashing or really misconfigured before any CORS change."
---
# Diagnose a failing browser request

## When to use

- The console blames CORS, or shows `ERR_FAILED` or a network error, on a request to an API you can run or read logs for.

## Not for

- Choosing which origins and credentials an API should allow.
- Build errors, or failures that come and go.

## Steps

### Parameters

| Parameter | Meaning | Default |
|---|---|---|
| Roles | none | none |
| Request | method, full URL and page origin of the failing call | read from the Network tab |

1. Open the Network tab, repeat the action and read the status of that request and of its `OPTIONS` preflight. The console's CORS sentence is not the diagnosis:

   | You see | Look for |
   |---|---|
   | No status, connection refused | Server not running, wrong port or URL, firewall. `localhost` may resolve to the IPv6 loopback while the server listens on IPv4 only |
   | 5xx | A server exception. Some stacks send error responses without CORS headers, so the browser reports CORS |
   | Preflight not 2xx | Auth, redirect or routing applied to `OPTIONS` |
   | 401, 403, 400, 422 with CORS headers | CORS works; the server rejects this request |
   | 2xx, but `Access-Control-Allow-Origin`, `-Allow-Methods`, `-Allow-Headers` or `-Allow-Credentials` does not cover the request, including a `*` origin on a request with credentials | Real CORS configuration fault |
   | 2xx with an HTML page, such as a login screen, where data was expected | A redirect or a wrong URL answered instead of the API |
   | Blocked, never sent | Mixed content, content security policy or an extension |

2. Replay it outside the browser, against a local or test server, with a harmless payload (anything but a read may write data). Take the method and headers from the Network tab:

   ```text
   curl -i -X OPTIONS "<url>" -H "Origin: <page-origin>" -H "Access-Control-Request-Method: <method>" -H "Access-Control-Request-Headers: <request-header-names>"
   curl -i -X <method> "<url>" -H "Origin: <page-origin>" -H "<request-header>"
   ```

   Repeat `-H` for each header, and add `--data '<test-body>'` if the request has a body. For a signed-in call add `-H "Authorization: Bearer <test-token>"` or `-b "<cookie>"` from a test account; do not paste real tokens into the chat. In PowerShell type `curl.exe` and pass the body from a file with `--data "@body.json"`. curl does not enforce CORS: judge by the `Access-Control-Allow-Origin`, `-Allow-Methods`, `-Allow-Headers` and `-Allow-Credentials` response headers.
3. On a 5xx, read the server terminal or log for the stack trace of that request. Do not guess from the browser.
4. Check the usual local causes in order: unapplied database migrations after a pull or merge, a new environment variable missing, a dependency service unreachable.
5. For a schema mismatch, follow the migrations table in Variants.
6. Fix the cause, then repeat the original action in the browser. The report or screenshot you started from may be out of date; recheck the server state.

Ignore unrelated yellow warnings, such as a popup opener policy notice, unless they block the action.

### Variants

| Case | File |
|---|---|
| Errors about a missing or duplicate column or table | `references/stack-python.md` covers Alembic and Django; other tools have their own status command |

## Stops

- The only server that reproduces it is production: read logs only; no test writes, no migration commands.
- A migration command would change a shared database: ask the user first.
- You are about to add a wildcard origin before seeing a status code: stop and do step 1.

## Done means

- The cause is named with its evidence (status, header or log line).
- The original browser action succeeds.
- Lessons worth keeping are handed to wrap-up.

## Failure modes

- Widening CORS hides a crashing handler and leaves a weaker server.
- A replay without the `Origin` header looks fine while the browser still fails.
- A replay without the browser's cookies or token returns 401 and proves nothing about the crash.
