---
name: backlog-grooming
description: "While you are listing future work, not building it: add means append a row to the backlog, never plan or implement. Reconcile the list with what shipped on request. Typed only."
argument-hint: "[the items to add, or 'reconcile']"
disable-model-invocation: true
---
# Backlog grooming: add means append

Input: $ARGUMENTS

While you are sorting what to do later, an agent that hears "add text-to-speech for the chat" and starts planning text-to-speech has misread the room. This recipe fixes the reading: nothing here is built.

**Use when**

- You are listing, sorting or deferring work, and the conversation is about the backlog document.
- An idea comes up mid-task and you say to park it.
- You ask to reconcile the backlog with what has been done.

## Steps

1. **Hold the mode.** Once you are grooming, every "add", "also" and "and this too" is an append until you say to build something. An implementation recipe that matches the words does not apply.
2. **Find the backlog.** The project's existing file (a backlog file, a docs page, a section of the plan). If there is none, create `BACKLOG.md` in the project's docs folder (or its root) and say so.
3. **Append one row per item,** in your words, tightened:
   - the item, as an outcome ("chat answers can be played as speech")
   - why, or who asked
   - the gate: *undecided*, *after launch*, *blocked on X*, or *ready*
   - a rough size only if you give one
4. **Do not expand it.** No design, no sub-tasks, no estimate you did not ask for.
5. **Reconcile on request.** Compare the list with the commit log and the session notes; move finished items to a done section with the date and the commit. Do not delete rows.
6. **Confirm in one line:** what was added, and how many items are open.
7. **Leave the mode only on an explicit signal,** such as "now build this" or "start on item 3".

## Examples

- You say: "also add text to speech for the chat answers". Append the row "Chat answers can be played as speech, gate: undecided" and reply: "Added. 4 open items."
- You say: "remove the done things from the backlog". Check each row against the log, move three to **Done** with their commit hashes, and leave one that looks done but has no commit, marked "done? no commit found".

## Defaults

- Two backlog files exist: use the one changed last, and name the other.
- A row looks done but no commit shows it: keep it open and mark it.

## Done means

The rows you named are appended as you worded them, nothing was built, and the reply says what was added. Hand any lesson worth keeping to wrap-up.

## Failure modes

- Starting to plan or build the item.
- Creating a new backlog file when one exists.
- Rewriting your item into something bigger than you said.
- Deleting completed rows instead of moving them. The history is the point.
- Pitching which item to build next when you did not ask.
