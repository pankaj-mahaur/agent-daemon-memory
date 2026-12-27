---
name: ai-layer-facts
description: "Use when you want written down, checked against the code and not old docs, which models and providers your app really calls, where the model call lives and its settings. No keys are copied."
---
# AI layer facts

A project overlay: facts of one project, not rules for changing it. Look for an existing notes file first (for example `docs/ai-layer-facts.md`, the suggested place). Fill it from the code and one real request, not from older docs. Write no keys.

## Fill in

- {client}: file and function every model call goes through
- {bypasses}: calls that skip that function, or "none"
- {model chains}: for each kind of task or input, the providers and model settings, in fallback order
- {response shapes}: which models return the answer in which field
- {timeouts}: limit per model, and the worst total for a whole chain
- {reload}: what must restart after a provider setting changes
- {which answered}: log line or health check naming the model that replied
- {guardrails}: checks on input or output that sit around the model call, and what each one can change, or "none"
- {logging}: where calls and failures are recorded, and what never goes in there
- {contracts}: response shapes and value lists that clients depend on
- {untouchable}: files or versions that stay byte for byte, or "none"
- {ask first}: changes that need a person's yes
- {test command}: checks this layer without paid calls, or "none"
- {checked date}: the day these lines were last confirmed

## Skeleton

```text
# AI layer facts (checked {checked date})
Client: {client}
Calls that skip it: {bypasses}
Model chains: {model chains}
Response shapes: {response shapes}
Timeouts: {timeouts}
Restart after a setting change: {reload}
Which model answered: {which answered}

Guardrails: {guardrails}
Logging: {logging}

Contracts: {contracts}
Do not touch: {untouchable}
Ask first: {ask first}
Test: {test command}
```

Two facts are easy to write wrong. A timeout often applies to each call, so a chain with fallbacks can take far longer than one limit suggests. And models or providers may return the answer in different fields, so send one request to each and read where the text is. These are real and possibly paid calls: use dummy input and a non-production key.
