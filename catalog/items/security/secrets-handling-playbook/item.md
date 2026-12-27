---
name: secrets-handling-playbook
description: "Use when handling API keys, tokens, passwords or private keys, or one just leaked. Where they must never go, how to scan and trust the scan, and the first decision after an exposure."
---
# Secrets handling

## Never put a secret in

Source, git history, client bundles, logs, error messages, URLs, screenshots, tickets, commit messages, test output or chat. Examples use obviously fake placeholders.

## Where they live

- Environment variables or a secret manager; in production prefer a manager over a file.
- Local env files are ignored by git. The app fails at start-up with a clear message when one is missing.
- Set a rotation interval and write it down.
- A key shipped to a browser is public. Ask what protects it (domain restriction, row-level rules, quota) and whether it ever reached history. Ship it only if the provider means it to be public and its limits hold on the provider's side. Otherwise keep it on the server and call through your own endpoint; if it has already shipped, treat it as exposed.

## Scanning

- Scan before commit and in CI, with the scanner and rules the repository already has.
- Cover tracked and untracked files, and scan history separately: a working-tree scan misses it.
- Trust a clean result only after the scanner reports the file count you expected and flags a fake secret planted in a temporary folder outside the repository.
- Allow-list by path and rule together, never by pattern alone, each with a stated reason.
- Reports carry rule, file and line, or a hash or length. Never the value, not even part of it.

## Pasted into a conversation

It counts as exposed. Say so, ask for rotation, carry on using a variable name. Hand secrets over by naming the variable for the person to set. A promise to rotate later leaves it exposed until done.

## Debugging a key without showing it

Compare its length with the expected format, compare a short hash with a known good copy, and check that the base URL setting exists.

## Found one: decide

| Left a trusted place? (committed, pushed, logged, sent) | Still valid? | Do |
|---|---|---|
| yes | yes | say what will break and wait for a yes; then, before any cleanup, revoke or rotate, update every consumer and check access logs |
| yes | no | check the logs for use while it was valid, then clean up |
| no | either | move it to the store and add the scan |

Deploy and CI secrets are the consumers people forget, and the next deploy breaks. Removing it from the latest commit fixes nothing because history keeps it, and a history rewrite does not remove other people's copies. Then follow <<item:secret-leak-response>>. Revoke steps differ by provider: check theirs.

## Traps

- A suppression comment or edited baseline to make the scan pass.
- Printing environment values while debugging.
- A test that prints the secret it checks.
