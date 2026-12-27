---
name: trigger-writing-rules
description: "Use when a skill or preset does not activate, fires on the wrong requests, or you are writing its description. Eight wording rules and an audit against your own prompt history."
---
# Trigger writing rules

Read when: you write or review the text that decides whether a skill or preset is picked up.

## Eight rules

1. Lead with a few words that the intended users are seen to repeat, spelled as they spell them. Keep at most one long quoted example.
2. Do not invent tidy phrases without evidence that people say them, in any language. Translated or polished forms can match nothing.
3. Guard each trigger against negation. "Do not" or "not now" beside the verb means the opposite, so a bare verb fires on the wrong intent.
4. Cover the spelling variants your evidence shows, such as mistyped or misheard product and tool names. A request is not always in the first sentence, so test longer messages too.
5. A bare link or a screenshot can be the whole request. Say so in the trigger.
6. Button text and printed "next step" lines come back word for word. Whoever prints one is writing a trigger.
7. Put the real phrase first, within about 80 characters: listings get shortened.
8. For a situation (a pasted error message, a risky change about to start), describe the situation. Do not invent quotes for it.

On rule 7, for Claude Code (checked 2026-12-24): `description` plus `when_to_use` is cut at 1,536 characters. When the whole listing exceeds its budget (1 percent of the context window), descriptions of the least-invoked skills are dropped first. Other hosts differ.

## Audit: phrases against history

1. Collect prompt history, human-typed messages only. Drop tool results, hook text, reminders, agent messages and dumped logs. With no transcript reader, search whatever you have (exported chats, shell or prompt history) as plain text.
2. List every trigger phrase from each description, preset and mode.
3. Level spelling variants before matching.
4. For each phrase count exact occurrences and distinct sessions.
5. Sort the phrases:

| Result | Action |
|---|---|
| Real and frequent, several sessions | keep, move to the front |
| Real but one-off, a full sentence from one occasion | shorten to its core |
| Never said | remove, unless it describes a situation |

6. Mark each phrase `keep`, `no-match` or `add-from-evidence` (a short phrase people use that no description carries).
7. Compare with what really fired. A skill can fire by the agent's judgement or by name, so a phrase that never matched does not alone prove a bad trigger.
8. Apply the change, then say the phrase in a fresh session.

Do not be surprised if many written phrases match nothing.

## Traps

- Some search or analytics tools match only the first few hundred characters of each prompt, so a phrase said later is missed. Treat the counts as a ranking, not exact figures.
- A description that summarizes the procedure makes the agent follow the summary and skip the body.
- Adding phrases to every skill lengthens the listing and gets more of them cut.
- In a shared repository, write triggers from the wording of the whole audience, not from any single contributor's habits.
- Collected phrases are private history. Keep the results local.
