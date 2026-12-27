---
name: stakeholder-message
description: "Use when you need the words to tell or ask someone: a message or email to a client, customer, boss or teammate with a question, a delay, a problem or a done report. Gives paste-ready text."
argument-hint: "[who it goes to] [what it is about]"
---
# Stakeholder message

A short message someone else will read, ready to paste. You send it; nothing is sent for you.

## When to use

- You need to ask a manager, client or reviewer something and want the wording.
- Work is finished or blocked and somebody has to be told.
- You have a rough message and want it cleaned up.

## Not for

- A message that has to sound like your own writing, such as an application or a public post. Use <<item:draft-in-voice>>.
- Walking you through what was just built or changed. Ask for a plain-words debrief instead.
- A long document or article.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | glance |
| scope | brief |
| roles | none |
| gate | review, per-action |
| isolation | none |

1. Write from what the conversation already holds. Do not reread logs or files to "get the full picture": a delayed two-line message costs more than a missing detail. If one needed fact is unknown, ask for that one fact and nothing else.
2. Take the recipient's language. If nothing says otherwise, use plain English, even when you were asked in another language.
3. Pick the purpose and keep its order.

| Purpose | Order |
|---|---|
| Asking | the question, one line of context, what you tried or the options you see |
| Done | what is finished, where to see it, what happens next |
| Problem | what happened, who or what it affects, what you need from them |

4. Keep it to one paragraph of 3 or 4 sentences. Go longer only when asked. A request for "shorter" holds for the rest of the session.
5. Write plain text: no headings, bold, list symbols or code fences inside the message, because many chat and mail boxes show them as raw characters.
6. When polishing a draft, fix grammar and order only. Add no claim, promise, date or apology that the writer did not make. If something in it looks wrong, say so below the message and leave the decision to them.
7. Trace each name, number, link, branch and date to something already in the conversation. If one cannot be traced, do that single lookup or ask for that fact. State the real level of testing: run once is not "tested".
8. Put the message in one code block so it copies cleanly. After it, add at most one line, and only for something that needs confirming.

Shape for a question:

```text
Should the export keep the old column names or switch to the new ones? The
import on the other side still expects the old ones. I can do either today;
keeping the old ones is the smaller change.
```

## Stops

- A fact the message depends on is unknown and not in the conversation: ask for it.
- The request is to send it: sending, posting or forwarding needs an explicit instruction naming the message and the recipient.
- The draft claims something the session shows is false: say which part before handing over.

## Done means

- One block of plain text that can be pasted with no editing.
- The first sentence carries the purpose, so a reader who stops there still knows what is wanted.
- Every fact in it has a source in the conversation or was confirmed.
- Any lesson about how this person writes to this recipient was offered at wrap-up.

Check before handing over: read only the first sentence and say what the reader would do next. If you cannot, reorder.

## Failure modes

- Investigating first and producing the text late, when the person was waiting to send it.
- Padding with greetings, well-wishes and closing offers that carry nothing.
- Making a tentative statement firmer while tidying the grammar.
- Writing for yourself: internal names and file paths that mean nothing to the reader.

## Project add-on

Empty by default. A project can add its recipients, the language and tone each expects, and the status format they prefer.
