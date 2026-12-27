---
name: memory-edit-and-forget-semantics
description: "Use when designing or reviewing how people see, edit and erase what an agent remembers about them. Sets what edit and forget must do, including derived rules, logs and tracked files."
---
# Edit and forget semantics for agent memory

Read when: you design or review the screen or command line where a person manages what an agent remembers.

## The minimum surface

What an agent keeps about a person must be fully visible and changeable by that person. Give every entry a small integer that never changes and is never reused, and use it as the handle everywhere.

| Action | Must do |
|---|---|
| list | filter by status, limit the count, machine-readable output, an option for all projects |
| show | words, origin, saved and accepted dates, times recalled, times the same mistake came back after acceptance, derived rule |
| edit | change the words, under the rules below |
| forget | erase the words from every copy, as below |
| export | hand the person their entries in a portable, safe form, as below |
| import | bring entries back through the same checks as new ones, skipping forgotten ones |

Give each entry a status that separates at least those waiting for review, those in use, those set aside or turned down, and those replaced by newer words.

If two spellings do the same thing (a short command and a longer subcommand), both must run one code path with the same confirmation and the same result.

Who may run the changing actions is a separate question: <<item:human-gated-memory-changes>>.

## What export leaves out

A file made to travel must not carry secrets or facts about the machine. Mask secrets and strip local paths, account names and internal ids. Tell the person to keep the file private all the same.

## What edit does

| Entry state | Result of an edit |
|---|---|
| accepted | the new words become a new accepted entry; the old one stays as history that the agent is never shown |
| pending or provisional | changed in place and sent back to review |

For an accepted entry with a derived rule, move the rule to the new number and keep the reason it was approved. Otherwise the rule points at history and nobody can trace it.

Edited text passes the same validators as new text: secret detection, and refusal of text written as a command to the agent. A refused edit changes nothing at all.

## Editor-based editing

- Pick the editor from the VISUAL variable, then EDITOR, then a platform default (Notepad on Windows, vi elsewhere).
- The editor must block until the file is closed. A graphical editor that returns at once leaves the text unchanged. For VS Code that means setting EDITOR to `code --wait`.
- When nothing changed, say so and name the likely cause. Do not report success.
- Offer a non-interactive form, such as a text option, for scripts and terminals without an editor.

The cheap test case: with the editor set to a program that exits immediately, the message says nothing changed and the entry is untouched.

## What forget does

Confirm by having the person type the entry's number again. A plain yes/no is too easy to hit by habit.

Erase the words from every place they live:

- [ ] the entry itself
- [ ] its older wordings in history
- [ ] capture logs: only the lines that hold its words
- [ ] proposal files waiting for review: only the lines that hold its words
- [ ] caches and working files the tool keeps inside its own store

Then report what forget did not do:

- **Derived rules keep acting** until removed explicitly. Name them and say so.
- **Files tracked by version control** are never rewritten silently. List each path so the person can edit it, and say that history still holds the old words.
- **Copies outside the tool** are not touched, including export files already handed to the person.

## Forgotten stays forgotten

An older export or a later capture can bring an erased entry back. Keep a fingerprint of each forgotten entry's wordings, one that does not keep the words, and have import and capture skip anything that matches.

## Review test

The tool's own test suite proves this on a throwaway store:

1. An entry with a unique marker word is created, accepted, edited once, given a derived rule and written to the capture log.
2. The test forgets it through the same code path a person uses.
3. A search of the whole store and project for the marker finds hits only in tracked files or rules that the output listed. Any other hit is a leak.
4. It imports an export made before the forget and captures the same words again: neither brings the entry back.

The leak that usually survives is the older wording or the capture log, because the delete touched only the current row.
