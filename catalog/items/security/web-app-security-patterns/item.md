---
name: web-app-security-patterns
description: "Use when building or checking login, one-time codes, password reset, sessions, public forms, rate limits, admin actions, webhooks or paid API calls in a web app."
---
# Web app security patterns: mistakes that pass review

Specific mistakes that survive review and green tests, in any language.

## When to use

While planning or building sign-in, sessions, one-time codes, reset, a write path, a public form, a limiter, an admin action, a callback, a webhook or a paid call, and as the security lens of a last review.

## Not for

- A pasted advisory or CVE: <<item:security-advisory-triage>>.
- A whole-app audit or an authorisation test matrix.
- Framework-specific settings: <<item:stack-security-overlays>>.

## Steps

Each pattern has a request that must fail in [prove it](references/prove-it.md).

### Sessions and identity (prove 1-4)

1. **A callback alone never creates a session.** It shows the provider spoke, not that this browser began. Require back a state value you gave that browser.
2. **A cast is not validation.** An array, object or decimal turned into an integer can be a real id. Check shape, then cast; first find what the old code did with odd input.
3. **Two matches on a non-unique field: refuse.** "Take the first" acts on someone else's record.
4. **Every id in a request is untrusted,** hidden fields included. Check ownership on the server for each read and write.

### Guards (prove 5-8)

5. **A handler outside the protected wrapper repeats all of it:** signed in, session fresh, role, anti-forgery token.
6. **Guard before anything that can fail.** A broken load ahead of the check can return content with a success status.
7. **Sending a token is not enforcing it.** Before enforcing, confirm every form posting there carries it, or real users are locked out.
8. **Hide account existence on every step,** not only the first. Neutral messages by default; naming the wrong field is a recorded product decision and those replies count against the limiter.

### Limits and cost (prove 9-12)

9. **Limit per identifier and overall.** A per-account limit misses one guess on each of thousands of accounts. When the overall limit fills, slow down, challenge or alert, and block only the offending source or endpoint.
10. **Partition buckets** by source, endpoint and identifier. One shared counter that blocks everyone when full is an outage anyone can trigger. Set thresholds per endpoint. If the limiter's store is down, refuse on sign-in and payment.
11. **Anything billed per call** (lookup, SMS, email, model) is limited before it is public, with a budget alarm too.
12. **A refundable counter is a signed type,** or the decrement can fail silently.

### Input and output (prove 13-15)

13. **Check the raw value; escape what passed.** Cleaning first can make hostile input look valid.
14. **An exception keyed on a field name admits any value there.** Match the placeholder value itself.
15. **Uneven checks are a smell:** one field pattern-matched, its neighbour only truncated. Text later rendered unescaped needs a character allow list.

### Redirects, writes, tokens (prove 16-19)

16. **Redirect only to listed destinations,** never to an address copied from a query parameter.
17. **Bind named fields only,** so a request cannot set role, owner, price or verified flags.
18. **Consume single-use tokens atomically:** one conditional update, act only if exactly one row changed.
19. **Webhooks:** verify the signature over the raw body with a constant-time compare, reject old timestamps, and store event ids so a repeat does nothing.

### Testing the guards (prove 20-23)

20. **A test never prints the secret** it checks; compare a hash or length.
21. **Test that the allowed caller succeeds,** and list guarded handlers from the route table or files, not by hand.
22. **Use a control for injection:** hostile input returns what nonsense returns, never the full list.
23. **A session lock can serialise a race test.** One session per worker; on a copy, remove the protection once, see the test fail, then discard the copy.

### Sign off a new write path

- Who can reach it? List every legitimate caller (page, app, integration, job). If there is none, only a forged request can reach it, so remove it.
- Does it write shared data? A row keyed on a client value that others point to has no ownership check.
- Is it authenticated and limited?

## Stops

- A fix that widens a check (looser cross-origin list, disabled validator, removed sign-in test): stop and find the cause.
- A key found in client code: check what restricts it and whether it reached version history before calling it a leak or safe.
- Send hostile requests only to systems you may test, never to live data.

## Done means

Each applicable pattern is handled or named as not handled, its request was actually sent, and the three sign-off questions are answered.

## Failure modes

- A fix worse than the bug, shipped because the bug's test passes.
- A new global gate that refuses everyone when it errors.
- A second code path beside the first instead of closing the first.
- Review by reading, with no request ever sent.
