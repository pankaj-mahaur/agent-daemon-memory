---
name: context-budget-audit
description: "Use when sessions feel slow or full, or before adding skills, agents or tool servers. Ranks what loads into the context window and the savings, report only."
argument-hint: "[folders to scan, or a planned addition]"
---
# Context budget audit

Find what fills the context window before any work starts, and what you would save by changing it. This is the cost view only. Change nothing without a decision.

## When to use

- Sessions feel slow, or answers got worse as the setup grew.
- Skills, agents, rules or tool servers were added recently.
- You want to add more and need to know if there is room.

## Not for

- Finding items that are never used. That takes a usage review.
- A full clean-up covering use, overlap and compliance.
- Shortening one prompt. Edit it directly.
- Choosing which model runs which job. Use <<item:model-tier-routing>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | light |
| scope | project and user setup |
| roles | none |
| gate | per-action |
| isolation | none |

Also settle: the window size of the model in use (ask or read it, never assume it), the folders to scan, and the share of the window that counts as too much (start at 40 percent).

1. Open the host's own context view if it has one. Its figures beat any estimate. Note what the host loads at start and what only on demand: some hosts defer tool schemas and skill bodies.
2. List every component with its count: instruction files at user and project level and everything they import, rule files, skill files, agent files, and tool servers with their tool counts.
3. Where the host gives no token figure, estimate from text length. Work out the characters-per-token ratio from one sample counted by the host or the model's own tokenizer, use that ratio everywhere so the ranking holds, and label every such figure as an estimate. Do the same for tool schemas: measure one you can read, not a guessed flat cost. Count a file mirrored into two folders once, and note the mirror.

   Read when: you want per-file numbers instead of hand counts: [counting script](references/count.md).

4. Split the total in two. Always loaded: instructions, rules, skill and agent descriptions, undeferred tool schemas. On use: bodies. An agent description is paid for in every session that can delegate, even if that agent is never called.
5. For each large component, write what points to it (an instruction, a command in use, a person), whether something else already covers it, and whether it fits this project. From those answers propose one of: leave it, load it only when needed, or take it out.
6. Set limits from your own figures, not from a fixed rule. Look hardest at:
   - the few largest entries that together make up about half of the always-loaded total
   - a file or description far bigger than others of its type
   - a tool server where most tools go unused, or that only wraps a command line tool the agent can already run
   - text that says the same thing twice across instructions, rules, skills and agents, or that is out of date
7. Do not judge by what you can see on disk. Tool schemas sit in no file of yours, so their share is easy to miss: set each server's figure beside the file-based groups before you rank.
8. Lead the report with the decision: the top three actions, each with its saving and what you lose by it. Then the other findings ranked by tokens saved, with the total that could be saved. Then the figures behind them: a table of component, count and tokens, the estimated overhead against the window size, and the room left. When asked to back up a finding, show its evidence: the file paths, the repeated text or the measured schema.
9. For a planned addition, add its estimate to the current figure and state the share of the window. Above your limit, propose removals first.

Cheaper habits to suggest with the report: keep the root instruction file short and stable, move long guidance into files loaded on demand, point to a file instead of pasting it, and compact at the end of a phase rather than at a token count. Before relying on a search or index tool to save context, check that it really covers this project.

## Stops

- The window size is unknown and cannot be read: ask. Do not report a percentage.
- A change would delete, disable or edit something: show the proposal and wait for the answer.

## Done means

- Every component type is counted or listed as not found.
- Estimates are labelled, and always-loaded is separate from on-use.
- Savings are ranked, with three named actions.
- Nothing was changed.
- A lesson worth keeping was offered at wrap-up.

## Failure modes

- Deferred schemas or bodies are billed as always loaded, so the ranking is wrong.
- A large item that is used every day is removed for its size.
- The audit is not repeated after components are added, so the figures go stale.
