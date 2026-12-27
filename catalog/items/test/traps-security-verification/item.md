---
name: "traps-security-verification"
description: "Use when a security fix, access check or token rule looks done and you are about to trust it. Seven ways it passes while the hole stays open, each with the request that exposes it."
---

# Security verification traps

A security change usually passes the request its author had in mind. These are the requests it did not get.

Send them only to a system you own or are allowed to test, on a disposable copy, with test accounts and records you can lose. Some of them write or delete when the guard is missing.

## Guards

### 1. Status says refused or fine, the body says otherwise

A protected page answers 200 and still carries the data, or a redirect goes out and the code after it keeps running.

- Request it with no session, without following redirects, and search the body for a string only an allowed user should see. Judge by that string, not by the status.
- Put the guard before anything that can fail or write. A guard that sits after a lookup can be skipped by making the lookup error.

### 2. The public handler skips what the shared helper checks

Protected routes go through a helper that checks expiry, disabled accounts and role. A handler registered as public reads the session itself and checks only that one exists.

- Take one cookie from a logged-out, disabled or lower-role test account. Send it to the protected route and to the public handler.
- Both must refuse. Then send a good cookie to both: both must work, or the first result proved nothing.

### 3. A token is printed, not enforced

The form shows a token and the server never compares it. Or enforcement goes on while one form or script does not send it, and that one breaks for real users.

- Before switching it on, list every caller of those endpoints: forms, scripts, mobile clients, scheduled jobs. Confirm each sends the token.
- After: no token is refused, a wrong token is refused, a real one succeeds, and the stored data matches all three.

## Inputs

### 4. Only a hand-made request reaches the code

You wired a write path and tested it with a request you composed. The real form names a field differently or never sends it.

- Submit from the real screen, capture the request, and compare its fields with what the handler requires.
- A branch that no real client can reach is a finding: remove it or connect it.

### 5. The fix casts first and checks later

Forcing hostile input into the expected type can turn it into a valid value. In some languages a non-empty list becomes the number 1, and record 1 gets deleted.

- Check the shape, then convert. Refuse anything else.
- Send a list, an object, an empty value, a negative number, a huge number and digits followed by letters. Each must be refused with nothing changed.
- Ask what the old code did with the same input. If it failed loudly and yours succeeds quietly, the fix is worse than the bug.

### 6. One field is validated, its neighbour is only trimmed

Two similar inputs, one matched against a pattern and the other just cut to length, is usually an oversight.

- List every field the handler reads and write its rule beside it. Any blank or "length only" needs a reason.
- Send the trimmed field a value its stricter neighbour would refuse: markup, a path, control characters, text far past the limit. Then read the stored record and every page that shows it.

## Keys

### 7. A visible key is waved through, or panicked over

A key in client-side source is not automatically a bug. It is one when nothing limits what a stranger can do with it.

- Name the limit: an origin or app restriction, a narrow scope, a quota. Check it in the issuer's console, then try the key from somewhere it should not work.
- Check that no secret key ever reached history. Search by a short prefix, so the full value does not land in your shell history:

```text
git log --all --oneline -S'<first characters of the key>'
```

A secret found in history is exposed even if a later commit removed it. Rotate it; rewriting history does not take back copies.

## Before you report

- For each guard: one request it refused and one it allowed, with the body or stored record you read.
- For anything you could not send: say it was not tested, and why.
