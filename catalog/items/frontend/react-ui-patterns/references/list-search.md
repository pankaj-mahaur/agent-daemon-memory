# Client-side list search

Read when: a list already loaded in the browser needs instant filtering. Skip it below about 30 items, for server-paged data and for ranked or meaning-based search.

## Method

1. When the data changes, build one search key per item: Unicode decompose, strip accent marks, lowercase, collapse whitespace.
2. On each keystroke, normalise the query once in the same way and split it into terms.
3. An item matches when every term appears in its key. An empty query returns everything.
4. Filter the flat list, then group it again.
5. Keep pinned rows outside the filter.

## Highlighting

Positions in the normalised key do not map back to the original text. Highlighting needs its own index mapping.
