# Carry-over list

Read when: taking the rules out of each parent before writing the merged skill.

One row per rule of every member, the base included.

| Rule | From which member | Base already states it | Why it matters | Where it lands |
|---|---|---|---|---|
| one checkable sentence | location | yes or no | the failure it prevents | section, add-on or reference file |

How to extract:

- A rule is anything that changes what the agent does: a must, a never, a threshold, an order, a stop condition, an exception.
- Read examples, tables, code comments and reference files too. Exceptions often live only there.
- Keep the scope of each rule as written. "Do not add tests to this folder" is not "do not add tests".
- A trap tied to one tool, platform or project goes to an add-on, not to the general text.
- A why that cannot be reconstructed is marked unknown, not invented. Ask before dropping such a rule.

The list is done when every member has been walked from first line to last.
