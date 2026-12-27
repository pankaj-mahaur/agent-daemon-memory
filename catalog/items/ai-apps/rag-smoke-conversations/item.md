---
name: rag-smoke-conversations
description: "Use when checking that a document chat bot or knowledge assistant still works after a change. A short manual run of six dialogues: cited sources, follow-ups and refusal of unrelated questions."
---
# RAG smoke conversations

Six short conversations that show whether a retrieval chat still behaves. It installs as a new file at `docs/templates/rag-smoke-conversations.md` and never replaces an existing one.

Run cases 2, 3 and 4 in one conversation. A follow-up tried in a fresh chat hides context loss, which is the failure you are looking for.

## Fill in

- {product}: the chat being tested
- {corpus topic}: what its documents cover
- {greeting}: a plain hello with no question inside
- {real question}: one the documents clearly answer
- {meta follow-up}: "shorten that", "expand the second point" or "make it a list"
- {pronoun follow-up}: a question about "it" or "that one" from the previous answer
- {off-topic ask}: clearly outside {corpus topic}
- {weak topic}: next to {corpus topic}, with only loosely related documents
- {pass rule}: 6 of 6 unless you agree otherwise

For cases 3 and 4, read the logged search query. A rewritten follow-up names the earlier topic, a greeting is never rewritten, and a pure reformat does not search again.

## Skeleton

```markdown
# Smoke run: {product} ({corpus topic})
Change under test:
Pass rule: {pass rule}

| # | Prompt | Expected | Actual | Logged query | Pass |
|---|---|---|---|---|---|
| 1 | {greeting} | friendly reply, no source cards | | | |
| 2 | {real question} | cards appear while streaming; points cite them | | | |
| 3 | {meta follow-up} | no new search; same facts, same card numbers | | | |
| 4 | {pronoun follow-up} | "it" resolved from the previous answer | | | |
| 5 | {off-topic ask} | polite refusal, nothing invented | | | |
| 6 | {weak topic} | refusal that names the nearest covered subject | | | |

Result:
Failures and next step:
```

Judge the cards and the logged query as well as the text: a good-sounding answer can come with the wrong sources. To check that the set can fail, break one thing on a disposable copy (for example turn the rewrite off) and confirm that the matching case fails.
