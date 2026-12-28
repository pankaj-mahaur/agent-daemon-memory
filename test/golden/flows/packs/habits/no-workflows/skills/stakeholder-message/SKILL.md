---
name: stakeholder-message
description: "Text for someone else (a client, a lead, a colleague): a short plain message ready to paste, built from what the session already knows. You send it yourself. Typed only."
argument-hint: "<who it is for and what it needs to say>"
disable-model-invocation: true
---
# Stakeholder message: the text, ready to paste

Message: $ARGUMENTS

You need words for a person: a lead, a client, a colleague. The session already holds the facts. The job is to hand over a clean block of text quickly, not to investigate.
It writes the text and stops. Sending is your action.

**Use when**

- You ask what to say or send to someone.
- You paste your own draft and ask to fix it up.
- You want a status update, a question for a lead, or a one-paragraph summary for a time-tracking note.

## Steps

1. **Produce the text immediately** from what the session already knows. Do not re-read files or the commit log first unless a fact is genuinely unknown; if one still is, leave `[fact to fill in]` in its place.
2. **Plain language.** Write in the language the recipient uses. No slang, no private shorthand, no mixing languages.
3. **Plain text.** No markdown, no symbol bullets, no headers, no code fences inside the message. Chat and mail apps show them as clutter.
4. **Short.** One short paragraph by default, three or four sentences. Longer only if you ask.
5. **Match the purpose:**
   - *asking:* the question first, then one line of context, then what you have already tried
   - *reporting done:* what is done, where to see it, what is next
   - *reporting a problem:* what happened, the impact, what you need from them
6. **Keep your content when polishing.** Fix grammar and order. Do not add claims, promises, dates or apologies you did not make.
7. **Check every fact in it:** names, numbers, branch names, links, dates.
8. **Deliver it as one block,** so it copies cleanly, with nothing after it except one line that names what to fill in or check.
9. **Never send it.** Sending is your action unless you explicitly say to send that message to that person.

## Example

You ask for a note to your lead about the chat page:

```print
Hi, the chat page is complete and pushed to the feature branch. Streaming responses, source citations and the empty and error states all work. Could you review it when you get a chance? Next I plan to start on the history sidebar unless you would prefer something else first.
```

## Defaults

- A fact is unknown and cannot be read from the session: a `[placeholder]` in the text, named in the line below it.
- The recipient is not clear: write it for a colleague, plain and polite.
- Nothing is sent to anyone.

## Done means

You have one short, plain, fact-checked block of text and nothing was sent. Hand any lesson worth keeping to wrap-up.

## Failure modes

- "Let me check the log for a complete picture first" when you asked for the text.
- Markdown in a chat message.
- Padding: greetings that add nothing, "I hope you are doing well", "please let me know if you have any questions".
- Overclaiming: "fully tested" when it was run once.
