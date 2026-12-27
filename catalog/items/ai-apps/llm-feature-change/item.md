---
name: llm-feature-change
description: "Use when a change touches a prompt, model id, fallback list, timeout, validator, threshold or safety check in code that calls a language model. Maps the call path and keeps deliberate guards."
---
# Change an LLM feature

Code around a model reaches users directly and regresses silently, and much of what looks redundant in it is deliberate.

## When to use

- A prompt, model id, fallback list, timeout, retry, validator, threshold or safety check is changing.
- A model answer or a tool argument is parsed, validated or post-processed.

## Not for

- Designing a feature limited to approved sources.
- Planning routing and budgets for cost.

## Steps

1. Stay read-only until the user has asked for a behaviour change.
2. Open the real call site and configuration. Treat the model, provider and chain named in docs, comments and function names as guesses until read there.
3. Map what connects: every place a model is called, any steps that depend on each other's output, rules that call no model, moderation and safety checks, prompts and output schemas, callers of the returned shape, and any call that skips the shared path, if there is one. Report such a call; do not copy it.
4. Plan anything beyond trivial first. A whitespace change to a prompt is not trivial.
5. Keep the deliberate choices:
   - fallback order and its triggers; bad requests and bad credentials still surface;
   - calls that go through a shared path keep doing so;
   - things the code keeps apart stay apart, and dependent steps keep their order;
   - a validator's veto holds at any confidence;
   - deterministic thresholds (money, personal data, compliance, moderation) stay in code and are not relaxed;
   - a safety check keeps where it runs, what it catches, what it does then and what it records;
   - return shapes, states and intent values. Adding a field is fine; renaming is a separate change.
6. Ask before changing a model (a near drop-in still differs in latency, refusals and format), a prompt, a tier, a threshold, safety words or the SDK version.
7. Give a new model-backed feature its own wiring and instructions so existing behaviour cannot shift.

| File | Read when: |
|---|---|
| references/fallback-chain.md | the change touches fallbacks, timeouts, retries or response parsing |
| references/tool-arguments.md | model output drives a function call or a write |
| references/safety-and-rules.md | a validator, threshold or safety check is involved |

8. Run `{test command}` and, outside production, make one real fallback trigger fire. Check: no key in the diff or logs; users see a safe error while model and status are logged server-side; logs hold no full prompts at normal level; output still matches its schema; a hostile input does not steer the new prompt; token budget unchanged or raised on purpose.

## Stops

- The code contradicts the description you were given: report it before editing.
- The change needs a weaker threshold, veto or safety check and nobody asked for that.

## Done means

- The call path was read, each behaviour change was asked for, and step 8 ran with results reported.

## Failure modes

- A reload watches code but not environment files, so the old key or model keeps answering. Restart.
- Timeouts add up: the worst case is every tier and retry timing out in turn, which can exceed what a route or proxy allows.
- An entry that looks like a duplicate in a fallback list may differ in host or quota; check before removing it.
- You guess which tier answers. Read it from logs.
