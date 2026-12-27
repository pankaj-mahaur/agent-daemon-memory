---
name: layman-debrief
description: "Use for putting what you just did into ordinary everyday words so you can understand the result: what it was, what changed, how to check, what is left for you. Four lines, typed only."
argument-hint: "[the work to summarise, or leave empty for this session]"
---

# Layman debrief: four lines you can read in ten seconds

Work: $ARGUMENTS

When a fix has taken many steps, what helps at the end is the easy version. Let that be the entire last reply, not something tacked under a long one.

## When to use

- A plain, brief or non-expert account is what you asked for.
- A job that reached into several files has just ended, such as a deploy, one refactor stage or an infrastructure repair.
- The work ran while you were elsewhere and you need to get up to speed.

## Not for

A change of one line. Two lines are enough there.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | one reply: four lines, or two for a tiny change, plus one for anything left undone or unchecked |
| scope | the work you name, or this session when left empty |
| roles | none |
| gate | hands-off: it only replies |
| isolation | none |

1. **Reply in the language the chat is in**, with everyday words; any technical term gets a short meaning beside it.
2. **Keep to four lines in this order:**
   - **What it was:** the thing that was broken or absent, said simply
   - **What changed:** your change, pointing to two files at the most
   - **How to check:** a single command or click that proves it
   - **Your part:** something to decide, something to do by hand, or "nothing"
3. **For infrastructure, lead with a comparison** drawn from daily life and put the actual names in brackets after it. A comparison that has to be explained is cut.
4. **Add one line for anything left undone or unchecked.** It stays in even when it spoils a tidy summary.
5. **A status table belongs only to work with a pile of steps:** columns for step, state and note.
6. **Then end.** Leave out the history of the chat, the full file list and any parting offer, apart from a single next action that is truly worth it.

## Examples

- **After repairing a deploy key.**
  - What it was: the code host was still holding the old lock of the server (its SSH key), so the handshake failed on each deploy.
  - What changed: the deploy secret now holds the new key; the code is untouched.
  - How to check: the newest deploy run shows green under Actions.
  - Your part: nothing.
- **Asked halfway through for the simple version of the work so far.** Give those four lines for the finished part and add: "Left: 2 of 5 parts."

## Stops

- Once the last of those lines is written, the reply is over; step 6 names what stays out.

## Done means

You have four lines, or two when the change was tiny, the unchecked part is named, and a yes-or-no question got its yes or no at the start. Lessons worth saving go to wrap-up.

## Failure modes

- Headings and paragraphs where a few lines were wanted.
- A technical phrase left bare, so "idempotent migration replay" means nothing to the reader.
- A confident summary that buries a step nobody checked.
- Chatty wording in text that will be sent outside the chat; what a colleague reads is plain and formal.
- A fresh explanation given where only yes or no was asked.
