---
name: generation-log
description: "Use when making images, clips or audio with a paid model. An append-only history, one line per render: price, prompt hash, seed and keep or reject, so dropped takes are not bought again."
---
# Generation log

One line per paid media generation call (image, clip, speech, music), appended to a local file, so you can see what was tried, what it cost and what was kept.

## Fill in

Look for an existing log in the project first and add to it. A second log splits the totals. If there is none, agree a path, for example `media/generations.jsonl`, and keep it out of version control unless the team wants it shared.

Append exactly one line after every call, failed ones included. Never edit or delete earlier lines.

| Field | Holds |
|---|---|
| time | ISO 8601 |
| run | your own id for this call |
| prompt_hash | first 12 characters of SHA-256 of the exact prompt sent; keep one method |
| model | name and version as the tool reports it |
| seed | the number, or null if the tool hides it |
| cost, currency | charged amount, or null if unknown; never a guess |
| rating | "accept", "reject" or null until judged |
| notes | one short line |

Optional, only when the tool gives them: job id, session, media type, requested size or length beside what came back, attached input count, prompt fix made before sending, outcome (clean, with concerns, stuck, needs information) and the concerns.

- If a verdict arrives later, append a new line with the same run id and only time, run, rating and notes. It costs nothing and is not a call.
- When the result is rejected, change the prompt. Re-sending an identical prompt in hope pays twice for the same idea.
- Leave prompt text, keys, signed links and personal details out.

## Skeleton

One call. In the file each object is a single line; it is wrapped here to read. Made-up values:

```json
{
  "time":"2030-01-15T10:04:00Z","run":"r1",
  "prompt_hash":"3f9a1c07b2de","model":"example-image-1",
  "seed":41,"cost":0.04,"currency":"USD",
  "rating":"reject","notes":"label text garbled"
}
```

A verdict that arrives later:

```json
{
  "time":"2030-01-15T10:30:00Z","run":"r2",
  "rating":"accept","notes":"verdict"
}
```

At the end of a session read the log and report two figures:

- Cost per accepted result: all costs, rejects included, divided by accepted runs. Count the calls with unknown cost and say so.
- Prompts run more than twice, by hash.

Offer what you learn as a suggested note for the user to accept. Do not change prompts or project rules on your own.
