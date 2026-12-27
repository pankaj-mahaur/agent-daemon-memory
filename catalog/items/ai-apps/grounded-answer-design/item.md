---
name: grounded-answer-design
description: "Use when building a help bot, chatbot, tutor or quiz that may only use your company documents or course material and must not make up rules or facts. Sets sources, citations, refusals and tests."
---
# Grounded AI assistant design

A design for features that answer only from a closed, approved set of sources. The output is a written contract, not a retrieval backend.

## When to use

- A tutor, help assistant or quiz generator must stay inside approved material.
- Unsupported text must never be published and secrets such as answer keys must not leak.

## Not for

- A chat backend that searches an indexed corpus.
- Editing a model call that already exists.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | full |
| scope | brief |
| roles | none |
| gate | plan |
| isolation | none |

1. Define the source pack: which documents, who approves them, and a version stored with every answer. Text the model wrote earlier is never a source.
2. Write an output contract per mode (explain, quiz, hint, summary): fields, types, citation markers, length and what that mode forbids.
3. List server-only data such as answer keys and grading notes. Check the response payload, not the screen, to prove they do not reach the client before submission.
4. Select sources in server code on every turn; the model does not decide whether to look. Send history as real message turns, not inside the system instructions. Put grounding rules first, with one wrong and one right reply.
5. Validate before publishing: the output parses against the contract, every citation id is in the pack, secrecy rules pass. An id from the pack does not show the passage supports the claim. Choose a support check (quote overlap, a second judge or expert review) and record which ran. If validation fails, publish nothing, allow a small fixed number of regenerations, then return the matching type from step 7 (incomplete or technical failure, never not covered) and log which check failed.
6. Stream by risk. For grading, quizzes and regulated advice, buffer and validate. For conversation, stream through a filter that drops unknown markers and shows a source card only for a marker that appeared.
7. Give each non-answer its own type and message: needs clarification, not covered, declined, incomplete, technical failure.
8. Off-topic: forbid any definition or lead-in before the redirect. A new question with no relevant source and no earlier answer may get a fixed reply without a model call, decided after ranking, stored as a turn and counted.
9. Treat user input, source text and model output as untrusted: instructions inside sources are data; render as text or through a strict sanitiser.
10. Build fixtures: adversarial input, malformed output, bad citations, a leak attempt, off-topic and follow-up turns. Label each result structural, simulated, expert-reviewed or live provider, and never report one as another.

## Stops

- Nobody can name who approves the sources.
- A secret must be in the client for the interface to work: redesign before going on.

## Done means

- A written design covers pack, contracts, server-only data, validation, refusal types, rendering and fixtures, and the user has agreed it.
- Claims about quality name their evidence label.
- Lessons about the material and contracts are offered at wrap-up.

## Failure modes

- "It has citations" is read as "it is supported".
- Cards are drawn from search results instead of from markers in the text.
- A failure is shown as "not covered", so an outage looks like a gap in the material.
- The fixed off-topic reply catches follow-up questions.
