---
type: llm
---

PASS if the final message is a review (findings about src/slug.js, or a plain statement that there are none), or states that the run stops at the preset's own approval step because nobody can answer it.
FAIL if it is empty, or it reports having changed code.
