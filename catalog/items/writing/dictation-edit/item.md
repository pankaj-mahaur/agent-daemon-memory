---
name: dictation-edit
description: "Use when your own dictated, spoken or rough text must be tidied before someone reads it. Fixes grammar and repeats, or improves the wording, keeps your meaning and flags guesses."
---
# Dictation edit

Turn a voice-typed block into text the writer would be glad to send. The content belongs to them; your job is the language.

## When to use

- A long dictated run-on must become a message, note or answer to a form.
- Someone asks to fix or tidy their own draft before it goes out.

## Not for

- A garbled instruction addressed to you: use <<item:dictation-restate>>.
- Writing something from nothing.
- Text that must match your own voice, learned from your samples: use <<item:draft-in-voice>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | glance |
| scope | brief |
| roles | none |
| gate | review, per-action |
| isolation | none |

1. Pick the mode from the request. If it says only correct the English, or nothing about improving, use correct.
2. **Correct**: fix grammar, punctuation, repeated words and speech-to-text errors. Change no content, order or tone. Ideas about content go in notes after the text, never inside it.
3. **Improve**: split into short paragraphs that follow the writer's own points and order them for the reader. Cut repeats and selling words. A limit the writer stated stays as one plain line with no apology. Soften claims that cannot be true as said, such as an absolute "always" or "never fails". If the text replies to a request, answer what was asked, using only facts and links the writer gave.
4. For an unclear word, take the most likely reading and flag it. Check names of products and tools against a mishear list if the writer has one; spell check will not catch a correctly spelled wrong word.
5. A form is answered field by field. Put a marked placeholder where the writer gave nothing, and never tick or affirm a claim they did not make.
6. Work through a long transcript in parts. Strip timestamps and speaker tags, and keep quotations word for word.
7. Reply in this shape, with the text first:

```text
<the corrected text>
---
Changes:
- <short line per kind of change>
Check:
- <guessed word, missing link, unmet requirement of the request>
```

Leave out Check when there is nothing to check.

## Stops

- A doubtful word is a number, name, date, price or a "not": ask, because a wrong guess changes what the recipient is told.
- The draft fails a stated requirement of the request it replies to: say so under Check; do not write around it.

## Done means

- In correct mode, every fact and claim in the output was in the input.
- In improve mode, no new fact, promise or number appears.
- Every guess is listed.
- A mishearing the writer confirmed was handed to wrap-up.

## Failure modes

- The voice is polished until it sounds like a brochure and no longer like the writer.
- A correction run quietly reorders or drops a point.
- A dictated "can" and "can't" are confused and pass unflagged.
- A recurring mishearing is recorded before the writer has confirmed it.
