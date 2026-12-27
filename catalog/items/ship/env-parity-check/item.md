---
name: env-parity-check
description: "Use when laptop, staging, production or hosts differ in config, or a renamed setting lingers. Compares variable names and keyed hashes across files and processes, read-only, values hidden."
argument-hint: "[environments to compare]"
---
# Environment parity check

Compare configuration across environments and report the gaps. Nothing is changed and no value is shown.

## When to use

- A feature works in one environment and fails in another with the same code.
- A deploy adds or renames a variable.
- A rotated key is still rejected although every file holds the new one.
- You want the example env file checked against what the code reads.

## Not for

- Replacing a key that leaked. That is a rotation job, not a comparison.
- General hands-on server work. Read <<item:server-ops-safety>> first and use this only for the comparison.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | the named environments |
| scope | env files and serving processes named by the user |
| roles | none |
| gate | per-action before reading production |
| isolation | none |

1. Ask which environments and files take part, how each is reached, which process serves each, and which names may differ. Get an OK before you read production.
2. Collect the names the code reads: search for environment lookups and read the config schema. This list is the reference that all files are judged against.
3. For each environment, make a list of name plus keyed hash of the value, on the machine that holds the value. Use one random salt for the whole run, the same everywhere. A bare hash of a short value can be guessed, so keep the hashes out of chat, tickets and the repository.
   - Container: run the same comparison inside it, with names and hashes only.
4. Hash the running process too, not only the files. On Linux, find the serving process from the listening port or the service's main process id, then read its `environ` file under `/proc` (same user or root).
   - Hosted platform: list the names with the platform's own command. If it does not return secret values, compare names only and mark the values unread.

| File | Read when: |
|---|---|
| references/hash-compare.md | you have to produce the hash lists |

5. Give each name one status:

| Status | Meaning |
|---|---|
| missing | code reads it, this environment lacks it |
| extra | neither the code nor the example knows it |
| empty | present with no value |
| default | absent and the code falls back silently; a fallback to development settings is the worst case |
| differs | expected for secrets and hosts, suspect for flags and limits |
| same | suspect when a production secret equals a lower environment's |
| file-not-live | the process holds another value than the file |

6. Check the example file: every name from step 2 is in it, with a comment and no real value.
7. Follow the one variable that selects the environment through each layer: host shell, container or orchestrator config, then the application's startup log line. A wrong value at any layer is a finding even if the app seems to work.
8. Report a table of name by environment with status words only, a count per status, and what you could not read and why.
9. Delete the temporary hash files and the salt. Any fix is a separate, approved change; after it, read the live process again.

Traps that make the result wrong:

- A variable already in the process environment usually beats the env file, so editing the file changes nothing.
- A process manager may restart an app with its saved environment. A refresh flag may add and overwrite but not remove.
- The `/proc` file shows the environment at process start. A name the app loads from a file at run time is not there, so confirm it with the app's own names-only output.
- Public build-time variables are baked into the client bundle. They need a rebuild, not a restart.

## Stops

- Production access is not approved.
- Reading would need a permission change. Run as the account that holds the file instead.
- A value would have to be printed to go on.
- You cannot tell which process serves the environment.

## Done means

- Every name from the code, the example and each environment has a status.
- The live process was read, or is marked unread with the reason.
- No value appeared in output, files or messages, and temporary files are gone.
- Any lesson worth keeping was offered at wrap-up.

## Failure modes

- A full environment dump, a resolved compose config or shell tracing prints every secret.
- A hand-made deploy archive carries a local env file to the server, and the comparison then reads the wrong truth.
- An empty result can mean you lack read access, not that nothing is set.
- Comparing files only and calling it parity misses the stale process.
