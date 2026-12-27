---
name: mcp-tool-design-review
description: "Use when a tool that an agent or model can call is planned or changing and nothing is coded yet: review its spec, inputs, schema, results and error messages first."
---
# Tool design review

Review the design; build nothing unless asked.

## When to use

A tool an agent calls is proposed, or its inputs, results or meaning change.

## Not for

- Writing or shipping the server.
- General rules for agent tools: use <<item:agent-tool-design>>.

## Steps

1. Read the current contract and the closest tool. Code, docs and the live tool list can be different versions: check the live one and say what you read.
2. Answer five parts:
   - Boundary: the one question or action it owns, what stays out, who owns the data, whether it changes state.
   - Shapes: typed inputs with defaults and limits; summary first; paging; marked truncation; ids the caller can pass back instead of resending content.
   - Evidence: what a result proves. Separate observed from inferred, show source and age, and return "unknown" when a search failed or was cut short, not an empty list.
   - Nearest alternative: why a new tool beats a parameter on an existing one.
   - Verification: calls covering errors, large results and missing data, on producer and caller sides.
3. Check that errors say what to do next, that repeat safety is stated, and that the name and description alone tell an agent when to call this tool and not its neighbour.
4. Verdict: build, change (list the changes) or do not build.

## Stops

- You cannot see the current contract or live tool: say the review is from documents only.

## Done means

- All five parts and a verdict are written.
- A lesson worth keeping was offered at wrap-up.

## Failure modes

- The review rests on docs that no longer match the running tool.
- The review turns into building.
