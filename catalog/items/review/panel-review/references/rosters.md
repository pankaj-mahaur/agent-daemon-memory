# Role rosters

Read when: the user asks for roles or a kind of team.

Use an installed agent that matches a role. Otherwise give a general agent the role card. All members read only.

## Reactions to a change or proposal

| Role | Looks for | Returns | Tier |
|---|---|---|---|
| support | what people will ask or get stuck on | likely questions and complaints | balanced |
| security | what could be abused or exposed | risks, each with how it happens | deep |
| first-time customer | what is unclear without prior knowledge | where they would stop, and why | balanced |

## Research

| Role | Looks for | Returns | Tier |
|---|---|---|---|
| researcher | what answers the question | findings with sources | balanced |
| second researcher | the same from another angle | findings, and where it would differ | balanced |
| claim breaker | reasons the findings are wrong (runs after them) | refuted, unproven, holds | deep |

## Build advice

| Role | Looks for | Returns | Tier |
|---|---|---|---|
| architect | boundaries, data flow, what will be hard to change | risks and options | deep |
| code reviewer | defects and unclear code | findings with file and line | balanced |
| test reviewer | behaviour no test would catch | missing cases | balanced |

## Audit

| Role | Looks for | Returns | Tier |
|---|---|---|---|
| security | input, access, secrets | exploitable paths | deep |
| correctness | wrong results and edge cases | failing scenarios | balanced |
| claim breaker | holes in "this is fine" | counterexamples | deep |
| interface (optional) | usability and accessibility | findings by screen | balanced |

## Parity pass

Does the new version still do what the reference did? The first two run in order.

| Role | Looks for | Returns | Tier |
|---|---|---|---|
| lister | every behaviour of the reference | a numbered list | fast |
| checker | each listed behaviour in the new one | kept, changed or missing, with evidence | balanced |
| claim breaker | what makes "nothing is missing" false | behaviours not on the list | deep |

## No matching agents

Default to a code reviewer, a claim breaker and a researcher.
