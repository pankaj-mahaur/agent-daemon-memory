---
name: lenient-llm-output-parsing
description: "Use when writing or fixing code that reads JSON, YAML or a tagged block from an AI model reply: parse errors, vanishing results, code fences or chatter, renamed tags, single quotes, cut-off output."
---

# Lenient parsing of model output

A model asked for a block will sometimes rename the tag, fence the payload, switch format or add prose around it. A strict parser then drops the result, often silently. Fix the source first, then be tolerant in a bounded way.

## When to use

- Code reads JSON, YAML or a tagged block out of free model text.
- Logs or users show results that vanish, though the model did answer.
- You cannot use schema-constrained output for this call, or it is one extra block at the end of a prose reply.

## Not for

- Deciding how to extract data from documents at all: that is a method choice, made before parsing.
- General try/catch and error design.
- Shipping a prompt or model change: run your evals for that.

## Steps

1. **Use the native mechanism if you can.** Check your provider's documentation for schema-constrained output or tool calls. With it you keep steps 2 and 5 to 7, and drop steps 3 and 4.
2. **Check the stop reason.** A reply cut off by the length limit is not a format problem. Raise the limit or ask for less; never repair a truncated block into something that looks complete.
3. **Match the tag loosely:** accept `-`, `_` and `:` between words, ignore case, and take the last complete block, because earlier ones are often drafts. Do this only for tags you defined.
4. **Parse in this order,** stopping at the first success: strip code fences; strict JSON; a safe YAML load or a JSON5 parser for single quotes and bare keys. Do not patch quotes with a regex: it corrupts values that contain an apostrophe or a colon.
5. **Validate the shape.** Require the type, keys and value types you need. A YAML loader accepts ordinary prose as one string, so "it parsed" proves nothing.
6. **Retry once** with the exact parser or validator error and a request for the block only. One retry, then give up.
7. **Fail visibly:** return a result that says ok or not ok with the reason, and keep "no block found" separate from "block unreadable". Log which step succeeded, without logging private content.

| File | Read when: |
|---|---|
| references/parser.md | you are writing the parser |

8. **Test with real replies.** Save each reply that broke the parser, with private data removed, as a fixture. Cover the clean form, each drift seen, two blocks, no block and a truncated block.

A rising share of replies that need a fallback is a signal to fix the prompt or move to native structured output.

## Stops

- The parsed value would trigger a destructive or paid action and it came from a repaired block: ask for confirmation or reject it.
- Two attempts have failed: return the failure, do not loop.
- The fixtures contain personal data you cannot remove: keep them out of the repository.

## Done means

- Every fixture passes, including the ones that must fail.
- No path returns an empty or default value as if it were the model's answer.
- You broke the validator on a copy and saw a test fail.

## Failure modes

- A default such as an empty list hides months of lost results.
- The first block is taken and it was the model's example or draft.
- The text the model quoted from a user contains your tag and is parsed as its answer.
