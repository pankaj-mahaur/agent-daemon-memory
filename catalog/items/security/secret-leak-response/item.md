---
name: secret-leak-response
description: "Use when a key, token or password was committed, pasted, logged or published. Kill the credential first, then check where it was used, clean history, tell people and add a guard."
argument-hint: "[what leaked and where]"
---
# Secret leak response

Assume anything exposed has been copied. Deleting the line or the message does not undo that; only revoking does.

## When to use

- A key, token, password, private key or connection string reached a repository, chat, log, ticket, build output or web page.
- A scanner or a provider reports an exposed credential.

## Not for

- A machine you believe is infected or has an intruder: handle that as a compromise first.
- A vulnerable dependency or a published advisory.
- Choosing how to store secrets when nothing has leaked.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | full |
| scope | one leaked secret and everything it opens |
| roles | none |
| gate | per-action |
| isolation | none |

1. Record type, where it appeared, when, who could see it and what it opens. Refer to it by name and a few trailing characters at most; never paste the value again.
2. Save the evidence that may vanish: provider and application logs with short retention, the page or message, recent deploys. Minutes, not hours: this does not delay step 3 on a live key.
3. Rotate. Change one thing at a time, say what you will change before you do it, and back up any config you overwrite so it can be undone. Create the new credential, put it where the service reads it, check the service works, revoke the old one. If it is being abused or can destroy data or spend money, ask at once, before creating the replacement, for the yes to revoke now, in one line with the expected outage. Stop any running spend (paid API loop, unexpected compute) at once. Some rotations also need active sessions or derived tokens ended.
4. Prove the old value is dead: one harmless read with it must be refused. Run it only on your own account.
5. Check reach. In provider logs from the first exposure (not from discovery) to revocation, look for unknown sources, new users, keys, roles, webhooks or deploy settings, data reads and spend. Rotate every secret that was readable with this one. No logs means "unknown", not "unused". Anything the intruder created survives rotation, so list it and remove it.
6. Clean history only if it is worth it. A revoked secret usually needs no rewrite; rewrite for data that cannot be revoked.

| File | Read when: |
|---|---|
| references/history-cleanup.md | the value or other sensitive data must be removed from git history |

7. While it runs, post one-line updates (checked, found, next). Notify those who need it: the owning team, the security contact, the provider if it asks, affected users or a regulator if personal data may have been read (a legal decision for a person). Short lines: what leaked, when, what is revoked, what is still unknown.
8. Add a guard: secret scanning at commit and push, the file pattern in the ignore rules, secrets moved to a secret store, narrower permissions and expiry on the new key. Test the guard with a fake secret in a throwaway branch and see it block.
9. Write the timeline: exposure, discovery, revocation, findings, cause, guard.

## Stops

- Before revoking, restarting or writing to production: say what breaks and wait for a yes. Make this quick.
- Before rewriting shared history or overwriting it on the remote: a separate yes.
- Signs of intrusion beyond this credential: switch to compromise handling.
- Never widen access or switch off a check to get a service back.

## Done means

- The old credential is refused and the service works with the new one.
- The exposure window is reviewed, or marked unknown with the reason.
- People who needed to know were told, and the guard has blocked a test value.
- Lessons were offered at wrap-up.

## Failure modes

- History gets scrubbed while the key still works.
- A second copy of the old secret (another environment, a build system, a teammate's file) breaks a service or keeps it alive.
- The new secret leaks the same way because the cause was not fixed.
