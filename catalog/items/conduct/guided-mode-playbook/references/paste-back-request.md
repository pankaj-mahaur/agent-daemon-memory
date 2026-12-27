# Paste-back request

Read when: you need output from the user and want it usable the first time.

Request, filled in with the real command:

```text
Run this in <shell>:
<command>
Paste everything it prints, errors included.
Replace any password, key or token with XXXX first.
```

| Verdict | Meaning | Next |
|---|---|---|
| good | the expected result is there | next step |
| bad | it failed or differs | the next step is the fix |
| alarming | data loss, an exposed secret, or the wrong machine or account | stop; do nothing more until that is checked |

For an exposed secret, the fix is to revoke and replace it, not to delete the message.
