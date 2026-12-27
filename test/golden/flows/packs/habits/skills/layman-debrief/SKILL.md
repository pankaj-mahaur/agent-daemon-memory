---
name: layman-debrief
description: "A short plain-language digest of what was just done, four lines you can read in ten seconds: what it was, what changed, how to check, what is left for you. Typed only."
argument-hint: "[the work to summarise, or leave empty for this session]"
disable-model-invocation: true
---
# Layman debrief: four lines you can read in ten seconds

Work: $ARGUMENTS

After a multi-step fix, the useful closing reply is the simple version. Make it the *whole* closing reply, not an appendix to a long one.

**Use when**

- You ask for a simple, short or layman explanation.
- Work just finished that touched several files: an infrastructure fix, a refactor step, a deploy.
- You were away while it ran and need to catch up.

**Not when** the change was one line. Two lines are enough there.

## Steps

1. **Write in the language you are chatting in.** Plain words, no jargon without a gloss.
2. **Four lines, in this order:**
   - **What it was:** what was broken or missing, in everyday words
   - **What changed:** what you changed, with at most two file pointers
   - **How to check:** the one command or click that shows it works
   - **Your part:** a decision, a manual step, or "nothing"
3. **Analogy first for infrastructure.** One comparison from ordinary life, then the real names in brackets. Drop the analogy if it needs explaining.
4. **Name what was not done or not verified** in one line. Never leave this out to make the summary look clean.
5. **Add a status table only when steps accumulated:** step, state, note.
6. **Stop.** No recap of the conversation, no list of every file, no closing offer unless one thing is genuinely worth doing next.

## Examples

- **After a deploy-key fix.**
  - What it was: the code host still remembered the server's old lock (an SSH key), so every deploy failed at the handshake.
  - What changed: the new key went into the deploy secret. No code changed.
  - How to check: the last deploy run in the Actions tab is green.
  - Your part: nothing. The staging remote still uses HTTPS and needs a separate fix.
- **A mid-task "what did you do, simply?"** The same four lines for what is done so far, then one line: "Left: 2 of 5 parts."

## Done means

The reply is four lines (or two for a tiny change), says what was not verified, and answers a yes-or-no question with yes or no first. Hand any lesson worth keeping to wrap-up.

## Failure modes

- A wall of text with headers.
- Jargon without a gloss: "idempotent migration replay" tells you nothing.
- Hiding an unverified step inside a confident summary.
- Casual wording in anything that leaves the chat. A digest for a colleague is plain, formal text.
- Explaining again when you asked a yes-or-no question.
