---
name: wiring-smoke-probe
description: "Use when a skill or hook did not trigger, or after an install or upgrade: prove that instructions, hooks, skills and tool servers load and fire in a coding agent session."
---
# Wiring smoke probe

Installed is not loaded, and loaded is not fired. Prove each with evidence the model cannot make up.

## When to use

- After installing or upgrading a hook, skill, plugin or tool server, or on a new machine.
- A skill or rule that should have applied did not.

## Not for

- An error thrown while running. Triage the failure itself.
- Whether the model obeys a rule under pressure. That is a behaviour test.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | light |
| scope | project |
| roles | none |
| gate | per-action |
| isolation | none |

1. Write the expected list: instruction files, hooks with their events, skills, tool servers. Note the surface (terminal, editor extension, desktop); test each you use, since they may not fire the same events.
2. Restart into a new session. Setup read at start is not picked up by the old one.
3. First message, for instructions:

```text
Do not use tools or write files. From each project or user instruction file already in your context, quote one full line and name the file. Say "not loaded" for any you cannot see.
```

4. Open the files and match each quote word for word. A paraphrase or a "yes, I can see it" is a fail. Where two files share a line, the quote proves neither.
5. For hooks, read what the hook left behind: its log line, output file or visible injected text, with a timestamp from this session. No trace? On a disposable copy of the setup, with the original saved, add one log line to the hook and trigger the event once.
6. For session-end hooks, close the session the way you normally do, then look for the trace.
7. For skills and tool servers, check the host's own listing, then send one plain request that should use each, without naming it. Confirm the call in the transcript.
8. Record a table: item, loaded, fired, evidence. Fix one gap, restart, and probe that row again.

To audit what a long session used, send this, then compare the list with the transcript. The model's memory of its calls is not evidence.

```text
List every skill, tool and helper you used in this session, with how many times each. Say "unsure" rather than guess.
```

## Stops

- A probe would need a write to a live service: use a read call, or leave the row unproven.
- A hook or server runs code you have not read: read it before triggering it.

## Done means

Every expected row is marked fired, loaded only, or missing, each with evidence or "not checked". Hand lessons to wrap-up.

## Failure modes

- With tools allowed, the model reads the file now and quotes it, so an unloaded file passes.
- A trace from yesterday's session is counted as today's.
- A skill that did not fire is blamed on wiring when it was listed: then its description does not match how you ask.
