---
name: rag-chat-pipeline
description: "Use when a chat backend answers from an indexed corpus: building it, or fixing failed follow-ups, empty or uncited answers, cards that do not match, off-topic replies or slow pre-answer steps."
---
# RAG chat pipeline

The server decides when and what to search; the model answers from what was found and cites it.

## When to use

- You are building a chat backend over an indexed corpus.
- Follow-ups fail, answers are empty or uncited, cards do not match, off-topic questions get answered, or replies start slowly.

## Not for

- A small approved source pack with fixed output modes.
- A model call unrelated to retrieval.

## Steps

1. Before the stream opens, check authentication, rate limit and input size, so failures can still return a status code.
2. Load history and earlier sources from the server by conversation id. Never accept either from the request body.
3. Classify the turn and rewrite it into a standalone query: "shorter" or "the first one" searches for nothing. Run independent cheap steps in parallel, never paired with the slow answer call. Give each a fixed fallback, and skip a call a simple rule can settle.
4. Search every turn that asks for information, decided by code, not left as a tool the model may call. Use keyword and vector arms together. Embed the query the way the corpus was embedded; if the store embeds for you, do not embed again.
5. Rerank. Do not let one distance threshold decide relevance; combine it with rerank or keyword evidence and tune on real queries. Pass the answer model a few more candidates than you show and let it choose.
6. Put grounding rules at the top of the instructions with one wrong and one right reply, pass history as message turns, number the sources, and forbid any definition before an off-topic redirect. Send a fixed reply without a model call only for a new question with no relevant source and no earlier answer.
7. Filter the stream and send a source card only after its marker appears.

| File | Read when: |
|---|---|
| references/citation-filter.md | writing or fixing citation markers and source cards |

8. Store the answer, cited sources and outcome, including refusal and failure. Handle disconnects and send a typed error event.
9. Keep the worst-case total of the calls that run in sequence, client library retries included, below the host's request limit. Give each call an explicit timeout and retry count from that budget. Rerank failure keeps search order; rewrite failure uses the raw message; search failure is reported as failure, never as "no sources".
10. Test the six conversations in <<item:rag-smoke-conversations>> and check each against its expected result: greeting, real question, follow-up about the last answer, pronoun follow-up, off-topic and weak topic. Write down each settled choice with what was tried and why it failed.

## Stops

- The index is empty or lacks the fields the query filters on: fix the data before tuning prompts.
- A live index returns nothing or the wrong passages: diagnose it first with <<item:rag-retrieval-diagnosis>>.
- A threshold or pipeline change has no before and after on real queries.

## Done means

- The six conversations behave as expected and every card shown matches a marker in the text.
- Timeouts and fallbacks were exercised, not only configured.

## Failure modes

- Vector search alone misses names and codes.
- History pasted into the system instructions is obeyed as rules or ignored.
- A pattern match for small talk skips search on a real question.
- A model used for reasoning rejects or ignores sampling settings and takes a different output limit setting; check its documentation before reusing a call.
