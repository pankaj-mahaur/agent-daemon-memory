---
name: human-gated-memory-changes
description: "Use when setting who approves what a model stores about itself or its rules: it only proposes, a human reviews and accepts before it takes effect. Covers the terminal check and its test."
---
# Human-gated memory changes

## Rule

1. **The agent proposes, a person decides.** It may add a pending entry. It never accepts, edits, erases, exports or imports one, and never changes a rule made from one.
2. **Two command sets.** Inside an agent shell, offer only list and show, limited to this project, with secrets masked. For a held-back entry, show why it was held, not its words. Changing commands, and views across projects, run only for a person.
3. **Count it as a person only if both hold:** the agent-shell marker is absent, and input and output are an interactive terminal. The marker is an environment variable the host sets in shells it gives the agent; check the host's docs for its name. With no such variable, rely on the terminal check and permission denies. If unsure, treat it as an agent. The agent never unsets the marker.
4. **Test the refusal.** On a throwaway store, call every changing command twice: with the marker set, and with it unset and input piped in. Each call exits non-zero and the store stays byte-identical.
5. **Cap what loads every session.** Set a byte limit per memory file and check it on each write. Over the limit, trim first.
6. **Instruction files:** show the proposed diff and let the person apply it. If they revert an edit, it stays reverted.
7. **Check a recalled note before acting** on the live file, history or log. A newer record beats an older note.
8. **Pruning:** list unused entries or skills with their last use; the person picks what goes.

## Why

A memory the agent can approve is a way for one bad input, or one wrong guess, to become a standing instruction in every later session.

## Exceptions

- Reading this project's entries needs no person.
- Asked in chat to forget or edit a note, the agent shows what would be affected and gives the exact command for the person to run in their own terminal. It does not run it.
- The marker and terminal check is a guard rail, not a sandbox: an agent with a free shell could get round it. Also deny the agent write access to the store and rule files in the host's permission settings.
