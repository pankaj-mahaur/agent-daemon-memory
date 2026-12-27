---
name: error-handling-patterns
description: "Use when deciding where to catch errors, how to log and report them, or what users see when an API call or payment fails. Also reviews code where errors are swallowed or fail silently."
---
# Error handling patterns

Default to letting an error travel up. Catch it only when you can do something with it.

## When to use

- Deciding where try and catch belong, or how errors cross layers.
- Deciding what the user sees when a call to another system fails.
- Reviewing code for swallowed errors.

## Not for

- A bug that is happening now. Reproduce and fix it first.
- Choosing or installing logging and tracing tools.
- Repairing badly formed model output. Use <<item:lenient-llm-output-parsing>>.

## Steps

1. Name the outer boundaries: request handler, queue consumer, command entry point, scheduled job. Give each one top-level handler.
2. Sort the failures:

| Kind | Examples | Treatment |
|---|---|---|
| operational (expected) | timeout, bad input, missing file, rate limit, constraint violation | handle at a fitting boundary, clear message, info or warn, alert only on a spike |
| programmer (broken assumption) | a null that cannot be null | no recovery; log at error with stack, alert, fix the code |
| process cannot continue | out of memory | let it rise, log as fatal, exit, let a supervisor restart |
| infrastructure | full disk, name lookup down, expired certificate | treat an unreachable dependency as a failed remote call and alert; a full disk or expired certificate needs a person, not a restart |

   Never report a programmer error as success or as an expected failure, and never hide it from the log and the alert. The user still gets the generic 500.
3. At each call, propagate by default. Catch only to recover (retry, cached value, default for optional data), to translate at a boundary, or to add context and rethrow. A validator that quietly returns a fallback leaves nobody knowing the input was wrong.
4. Type the errors. Carry fields (entity, id, field, rule) so no handler parses message text. When an error crosses a layer, wrap it with the current operation and keep the original as the cause.
5. Translate in one central place per boundary. Over HTTP: invalid 400, not signed in 401, forbidden 403, not found 404, conflict 409, rate limited 429, bad upstream reply 502, temporarily unavailable 503, upstream timeout 504, anything unknown 500 with a generic body and the details in the server log. For 429 and the upstream cases, say in the message whether trying again helps. Never send internal messages, host names, stack traces or query text to a client. A queue consumer retries transient failures with growing delay while attempts remain, then dead-letters with the reason. A command line tool prints a short message for a user mistake and exits 1; for the unexpected it prints detail and exits 2 (or follow the project's exit codes).
6. Expected absence is not an exception. Return an optional or result value when the caller treats it as normal.
7. Log once, where the error is handled. Include operation, error type and message, request or job id, and the stack for programmer errors. Never log passwords, tokens or whole request bodies. Use warn for what you recovered from, error for what needs a person.
8. Hunt silent failures. For each, ask what the caller now believes happened:
   - an empty catch
   - a catch that returns a default, an empty list or success
   - log and continue while the caller thinks it worked
   - an async call that is never awaited, or a background task nobody reads
   - a catch spanning several steps, so different failures look alike
   - an ignored error return
9. Prove it. On a test copy, never live, force each failure and read what the user sees and what the log says. In review, every catch block must recover, translate or add context.

Open the matching file when the case applies:

| File | Route |
|---|---|
| async | Read when: tasks run concurrently or in the background: [async](references/async.md) |
| UI | Read when: a user interface must survive a render or action failure: [UI boundaries](references/ui-boundaries.md) |
| retries | Read when: something may be retried: [retries](references/retries.md) |
| remote calls | Read when: calling a model or another network service: [remote calls](references/remote-calls.md) |

## Stops

- You cannot say what should happen when a call fails, such as whether a payment may be repeated: ask before writing the handler.
- Forcing a failure would touch live data or a real third party: do not do it; use a copy or a fake.

## Done means

- Each boundary has one handler and one mapping.
- Every catch recovers, translates or adds context.
- Each forced failure showed a safe message and a useful log line.
- A lesson worth keeping was offered at wrap-up.

## Failure modes

- Each layer catches, logs and rethrows with nothing added, so one failure appears five times.
- Exceptions drive normal control flow.
- A request that can never succeed is retried.
- Every expected error raises an alert until alerts are ignored.
