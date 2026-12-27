---
name: credential-triage-checklist
description: "Use when an API says invalid key, unauthorized or 401 and your code seems fine. What to check first: the value your process holds, its length, last four characters and base URL."
---
# Credential triage checklist

Read when: a key or token is rejected and you are about to blame the service, the library or your request code.

The usual cause is plain: the value was cut short when it was copied. Check the value before you change code.

## Rules

- Never print, log or paste the whole key, also not to show it to an assistant. Report set or not set, the length and the last four characters.
- Check the value the failing process holds. Your terminal may have a different one.
- Change one thing, then repeat the smallest authenticated call.

## Checks, in order

1. **Set at all.** The variable name the code reads matches the name you stored, letter for letter.
2. **Length.** Compare with a known-good copy, or with the format the provider documents. A few characters short means a bad copy: copy again with the copy button rather than by selecting text. If the key cannot be shown again and you have no saved good copy, create a new key, copy it with that button, store it, then revoke the old one once nothing else uses it.
3. **Last four.** They match the known-good copy, or the ending shown in the provider's key list. A mismatch means an old or different key.
4. **Edges.** No quotes, spaces, line break or carriage return became part of the value. A length one or two too long points here.
5. **Base URL.** It is set where one is needed, and it belongs to whoever issued the key. A key from a gateway or a compatible provider fails against the default address.
6. **Load order.** A variable already exported in the shell or set by the host can win over your env file. Restart the process after an edit.

For a shell variable (use your own name for `API_KEY`), these show the length and the ending only:

```text
printf '%s' "$API_KEY" | wc -c
printf '%s' "$API_KEY" | tail -c 4
```

If an app loads its own env file, log the length and last four from inside the app instead, then remove the line.

## Only when all six pass

- Read the exact status and error body: revoked, missing permission, quota or billing, wrong model or project.
- Try the same key with the smallest call outside your code. If that works, the fault is in your request.
- Then look for a service outage.

## The trap

"The key is definitely right" usually means it was right where it was copied from. Comparing length and ending takes a minute; repeated changes to code that was never wrong take much longer.
