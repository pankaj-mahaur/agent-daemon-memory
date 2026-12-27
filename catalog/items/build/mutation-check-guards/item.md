---
name: mutation-check-guards
description: "Use when you doubt that a test really tests anything. Comment out, flip or remove the safeguard on a copy, confirm a test fails for that reason, then put it back."
---
# Mutation check a guard

A check that has only ever passed has proved nothing yet. Break the guarded code on purpose and watch the check notice.

## When to use

- A guard was just added, or one is about to be trusted: access control, token or signature check, quota, consent, delete protection, feature flag, input validation.
- In review: make at least one mutation of your own against the riskiest guard.

## Not for

- Auditing a whole suite for hollow tests.
- Writing ordinary tests or speeding them up.

## Steps

1. List the guards the change adds or relies on, riskiest first.
2. Work on a throwaway copy, worktree or branch, with the starting state committed or copied. Confirm the chosen check passes before changing anything.
3. Write down which check should fail and with what message.
4. Plant one small, realistic defect in the guarded code, not in the test:
   - invert the condition or return early
   - drop the call to the check, or delete its registration line
   - widen the allowed set, or skip the audience or signature comparison
   - move a limit by one
   - for a lint rule, add the form it forbids in a scratch file
5. Run the smallest check that should fail.
6. Judge it. It counts only if that named check fails for the stated reason. A syntax or import error, a timeout or an unrelated failure does not.
7. If it stays green, the guard is hollow or never reached. Common causes: the test does not get to the guard, asserts on a mock, is not collected, is skipped in this environment, or a second guard covers the same case. Strengthen the check and repeat.
8. Restore from your saved copy, or reverse your own patch. A blanket checkout of the file also erases uncommitted work, and a shared stash belongs to everyone using that checkout.
9. Run green again and read the diff for leftover mutations.
10. Record one row per guard in the change description:

```text
Guard | Mutation | Failing check and message | Restored | Status
role check on delete route | removed the check | plain-user delete test, expected refusal | yes | observed
no direct env reads | added one in a scratch file | lint run names the rule | yes | observed
quota limit on uploads | not planted | none | n/a | blocked: only runs against live data
```

## Stops

- The only way to run the mutation touches shared, deployed or production state (live data, running services, remote settings), or the only copy of the code: mark it blocked.
- The restore cannot be confirmed: stop and say so. Report results only after restoring.

## Done means

- Each guard has a row marked as observed, or marked blocked with the reason.
- The tree matches its starting state and the check is green.

## Failure modes

- Several mutations at once: you cannot tell which one was caught.
- Accepting any red as proof.
- A cached or stale build that makes the mutated run look green.
