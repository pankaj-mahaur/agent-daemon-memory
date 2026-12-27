---
name: rag-retrieval-diagnosis
description: "Use when a bot over your knowledge base says it found nothing though the page exists, pulls unrelated passages or answers from an old document. Finds which search stage loses the right one."
---
# RAG retrieval diagnosis

Read the index and the retrieval step before you change a prompt, swap a model or re-ingest. A prompt edit cannot help if the passage never reached the model.

## Check in this order

Take one failing question. Change one thing at a time.

1. **Log what was searched.** Record the exact search text after any rewrite, and the raw hits with their scores and distances. If the text is a bare follow-up ("tell me more"), fix the rewrite first.
2. **Same embedding model on both sides.** The query must use the model, dimensions and input preparation (prefixes, normalisation) used for the stored vectors. A mismatch gives nearly equal distances and a random-looking order. It looks like corrupt stored vectors and is usually not.
3. **Both thresholds.** A distance cut can sit inside the vector query and again after keyword and vector results are merged. A cut tuned for another model can drop everything.
4. **Run the keyword arm alone.** If it finds the passage, look at the vector arm. If the vector arm errors, the pipeline should fall back to keyword search, not return nothing.
5. **Chunks.** One vector for a long article averages many topics, so narrow questions miss. Split by section and put the section heading in the weighted title field.
6. **Field weights.** Check which fields the keyword query searches and how heavily.
7. **Count before you filter.** Facet the live index by category, type and language. A filter on a value that is not there returns nothing.
8. **Read the stored record.** Some content may hold only a summary, so the detail asked for is not indexed at all.
9. Only now consider a prompt change. Re-ingest only when a step above shows that the stored data is wrong.

## What to write down

| Field | Value |
|---|---|
| Failing question | |
| Search text sent | |
| Embedding model at ingest and at query | |
| Top hits with scores | |
| Cause | |

## Done

- The cause is named, with the query and its hits as evidence.
- The failing question now returns the right passage.
- A few questions that worked before still work.

## Traps

- Judging the vectors bad from flat distances without checking the query model first. This costs a full re-ingest.
- Filtering by category names you assumed instead of counted.
- Changing several things at once, so the cause stays unknown.
