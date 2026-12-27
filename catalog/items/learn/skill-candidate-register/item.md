---
name: skill-candidate-register
description: "Use when planning which agent skills to build next or checking whether an idea is already covered. A register format with overlap verdicts and a generic seed list."
---
# Skill candidate register

Ideas for new skills, each checked against what exists, so nothing gets built twice. Keep one file of at most 200 rows. It does not find gaps inside one project and does not write the skill.

## Columns

| Column | Holds |
|---|---|
| name | short working name |
| trigger | the situation, in the words a user would type |
| encodes | what the skill would know or do |
| nearest | closest existing item, or none |
| verdict | new, extends, covered, or hook instead |
| status | parked, extends, or built |
| evidence | a count of times seen, or blank; no quotes |
| area | which part of your library would own it |

## Rules for a row

- Compare with existing descriptions before adding. At about 70 percent overlap, extend that item; do not make a second one.
- If the real problem is that a rule is not followed, the verdict is hook instead: enforce with a hook or setting.
- Before cloning an item, try adding the user's phrases to its description.
- A guard idea needs a bypass for trivial cases and stays silent when satisfied.
- "Built" rows name an item that exists. "Parked" rows name an area. When unsure, park.
- No company, client, project or person names.

## Sample row

| name | trigger | encodes | nearest | verdict | status | evidence | area |
|---|---|---|---|---|---|---|---|
| changelog check | "did I update the changelog?" | compare the change with the changelog | none | new | parked | seen 3 times | release |

## Seed list

All parked, with no demand figures. Seed rows leave nearest and evidence blank and take their area from the heading. Verdicts are guesses until you check them against your own library. Ideas that widely shared skill collections clearly cover are left out. Some rows still have near neighbours in them, so compare before you build.

## Conduct and talk

| name | trigger | encodes | verdict |
|---|---|---|---|
| guided walkthrough | the user will run the steps | one step at a time, each checked | new |
| outgoing text check | text is about to go to someone else | match its wording to the reader | new |
| leftovers ledger | a task just ended | what remains inside scope, no padding | new |

## Git and safety

| name | trigger | encodes | verdict |
|---|---|---|---|
| branch guard | writing on the wrong branch | block the write | hook instead |

## Quality and release

| name | trigger | encodes | verdict |
|---|---|---|---|
| second-opinion check | a pasted claim from another assistant | verify each point | extends output verification |
| helper output contract | delegated work returns loose prose | fixed result shape | hook instead |

## Operations and cost

| name | trigger | encodes | verdict |
|---|---|---|---|
| terminal paste triage | pasted command output | good, bad or alarming verdict | extends debug triage |
| harness recovery | the assistant tool misbehaves | diagnose its setup | extends a configuration item |
| dev environment preflight | a script will run on an unfamiliar machine | check what it assumes about the system | new |
