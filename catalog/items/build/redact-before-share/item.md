---
name: redact-before-share
description: "Use when a log, config, screenshot, sheet or transcript must be sent, posted or published. Hides or removes secrets, client names, emails and phone numbers on a copy, leaving the original."
argument-hint: "[file or folder] [audience]"
---
# Redact before share

Send less, replace the rest on a copy, and have a person read it before it leaves. This lowers risk; it does not guarantee anonymity.

## When to use

- Logs for a vendor, an issue report to be posted, a spreadsheet or transcript for people outside the team, sample files for publication.

## Not for

- Opening up a code repository: its history keeps old content and needs its own job.
- Legal anonymisation or regulatory compliance.
- A secret that has already leaked. Rotate it first.
- Data that should not be shared at all.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | the material in scope |
| scope | one copy for one audience |
| roles | none |
| gate | plan (audience and cut), per-action for sending |
| isolation | workspace |

1. Ask who receives it and what they need it for. Drop every file, column and section they do not need. Removal beats masking.
2. Ask for terms only the user knows: client and project names, internal hosts, code names, nicknames, amounts. Keep the list outside the output folder.
3. Copy into a new folder. Leave out version history, environment and key files, caches and hidden files.
4. Scan by kind: API keys and tokens, connection strings with passwords, private key blocks, signed URLs, cookies and authorization headers; emails, phone numbers, addresses, government and payment numbers; person names; IP addresses and hosts; home folder paths with a user name; the listed terms, including case and spelling variants.
5. Look where text search misses: file names, document author and metadata, comments, tracked changes, hidden sheets and columns, speaker notes, screenshots, photo location data, archives inside archives, encoded strings.
6. Replace consistently, one stand-in per real value (`PERSON_1`, `HOST_2`), so relations survive. The mapping table stays with the user. Secrets get a plain placeholder and no mapping. Strip what step 5 found: delete comments, speaker notes and hidden sheets or columns, resolve tracked changes, clear metadata and location data, rename files. In images and PDFs, remove the underlying content or crop, export a new file, then reopen it and try to select or search the removed text.
7. Rescan the output with the same patterns and terms. Fix and repeat, at most 3 rounds, then list what remains.
8. Generalise details that identify someone together: role plus date plus place, rare values, very small groups.
9. A person reads the result: all of a small one; for large data, a sample of each file or column plus the free-text fields. Sending is the person's action. Leave out of the copy anything that could not be inspected, unless a person has opened it and chosen to keep it.
10. Report kinds, counts and places, never values:

```text
removed: <files, columns, sections>
replaced: <kind> x <count>
not inspected: <images, binaries, other; left out, or kept by the person's choice>
remaining risk: <what a reader could still infer>
```

## Stops

- The audience or purpose is unknown.
- Regulated data (health, payment, children, government ids) is present: ask which rules apply.
- A live secret turns up: say so, and it gets rotated whether or not this copy is sent.
- Items remain after 3 rounds: the person decides each one.

## Done means

- The original is unchanged and the copy parses in its format (valid JSON, CSV and so on).
- The last rescan is clean, or every remaining hit is listed.
- The report quotes no removed value.
- A person has read the output.
- Nothing uninspected is in the copy, unless a person opened it and chose to keep it.
- Any lesson worth keeping was offered at wrap-up.

## Failure modes

- A black box drawn over text that is still underneath.
- Hashed emails or phone numbers, which can be recovered by guessing.
- A diff or report that quotes the secrets it removed.
- Trusting automated name detection: it misses many names in free text.
- A blind replace that breaks the file format or cuts inside longer words.
