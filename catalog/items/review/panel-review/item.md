---
name: panel-review
description: "Use when you want several opinions on a plan, document, copy or code change, or a team of experts or roles, such as support, security or a new customer, to react to it. Nothing is edited."
argument-hint: "[scope] [lenses or roles] [threshold]"
---

# Panel review

Several independent readers, none of them editing. A lens review gives each reviewer one question and lets only well supported findings through a separate scorer. With named roles, each reacts in its own words and the views are merged unscored.

## When to use

- A change or deliverable deserves several angles, not one reader.
- You want named roles to react, or suspect objections are being missed.
- Earlier reviews produced piles of nits and false alarms.
- Non-code work (copy, design, research, plan, operations document) needs a structured read.

## Not for

- A quick second opinion from one reviewer.
- One verdict on a hard choice between options. Use <<item:decide-council>>.
- A bug hunt on a page or feature that ends in fixes. Use <<item:deep-review>>.
- The sign-off right before commit or release.
- Choosing a winner among several open-ended drafts.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | panel |
| size | 3 lenses (default) or 4; named roles 2 to 5 |
| scope | named in one line |
| roles | none |
| gate | decision; for named roles also plan, before launch |
| isolation | none |
| stop.check | every surviving finding has a place, a failing scenario and a score; for named roles every member is merged or on the failed line |
| caps | 1 round; perRun 9 |
| cost-line | 4 + 1 + 4 |
| stagnation | a lens rerun that adds no new root cause |

First name the scope in one line: files, diff range or document, and the question. If you cannot, stop and ask. When the user wants roles or a kind of team to react, follow Named roles; otherwise run the lens review.

One result ends the run: `converged` (every chosen lens ran and every finding was scored, or every launched role is accounted for) or `capped` (the agent cap, or a diff too large to cover; name the parts not reviewed).

### Lens review

The threshold is a score of 80 unless the user names another before the run.

1. Pick lenses by what changed or from the field table. Give each one question, and remove overlaps before launching.

| File | Read when: |
|---|---|
| references/field-lenses.md | the work is not plain code, or you need a lens set for a field |

For code, a good default is correctness, failure handling and security. Add fit with the codebase or tests as the fourth.

2. Run each lens in a fresh context with only the scope and the material. Leave out any explanation from whoever made it, your suspicions and the other lenses' output. Every lens brief ends with: report nothing if you find nothing.
3. Require for every finding: place (file and line, or a quoted location), a concrete failing scenario, and the rule or promise it breaks. Without a scenario it is a question, listed apart.
4. Merge findings with one root cause into one.
5. Give one scorer the findings and the material, not the finders' reasoning. It rates each 0 to 100 for how sure it is that the finding is real and matters. Drop problems that existed before the change, ones a linter or compiler catches, and nits.
6. Optionally, take the findings at or above the threshold, highest score first, and send up to 4, one each, to a <<item:refuter>>. A refuted finding is dropped and counted.
7. Report the findings at or above the threshold, ranked, each with score and evidence; if step 6 ran, mark those beyond the 4 as scored but not tried. State how many were filtered without listing them. If none clears, say so in one line. Split a large diff by module to stay inside the cap.

Variant, intent split with two reviewers: one gets the project's written standards, the other what the change claims to do. The second keeps a table of claim, done or not, and where, and lists behaviour nobody described and unhandled cases (empty, duplicate, permission, concurrent, half failed). Report the two separately, without re-ranking across them. If no claim or spec exists, skip the second rather than infer one from the code.

Without subagents, run the lenses one at a time, then score in a fresh pass without your notes, and say the independence is weaker.

### Named roles

| File | Read when: |
|---|---|
| references/rosters.md | the user names a kind of team, or a role has no installed agent |

1. Find the installed agents now, from what the host reports and the project's and user's agent folders, never from a remembered list. On a name clash the user's own wins, then a plugin's, then a built-in one. Leave built-ins out unless asked.
2. Unless the roles are already named, show a short menu with a line per agent, grouped by folder or shared name prefix, with counts. Accept numbers, loosely matched names or a whole group. A role with no installed agent gets a general one with a role card, marked as such.
3. Cap at 5. If more are chosen, ask which to keep.
4. Print the roster and the cost in agent calls, then wait for a yes. A role's tier says how strong a model it needs.

```text
Team: support (balanced), security (deep), first-time customer (balanced, role card)
Cost: 3 agent calls: 1 deep, 2 balanced. Go?
```

5. Note the working-tree state. Launch the members together, read-only, each with its role, the same question and material. Ask each to react in its own words and point to what it saw (file and line, or a quoted place). A role that needs another's output runs after it.
6. Compare the tree with the noted state and report any change without undoing it.
7. Merge into agreements, conflicts (who said what, and what would settle it) and next steps, each attributed. Then a "Failed" line, "none" included: a member that errors or returns nothing goes there with the reason, and you never write what it would have said. Check a claim before a next step rests on it. With one member, just give its answer.

## Stops

- The scope cannot be named.
- No agent is installed for the roles and the user declines role cards: say so and stop.
- The roster and cost get no yes: launch nothing.
- The lenses you want need more than the cap of 9 agent calls. Take them yourself in turn, or narrow the scope.
- The user asks for fixes: finish the report first. Nothing is edited or posted by this run.

## Done means

- A scored list with evidence, or the one line that nothing cleared the bar. For named roles, a merged view in which every member appears or is on the failed line, with conflicts shown.
- The filtered count, the lenses used and anything not covered are stated.
- The files are unchanged, or a change seen since launch was reported.
- Any lesson worth keeping was offered at wrap-up.

## Failure modes

- Role answers pasted one after another and called a summary, or agreement between copies of one model read as proof.
- The scorer reads the finder's reasoning and simply agrees.
- A role that never opened the material answers in generalities. Ask it for the file and line.
- A lens with no permission to stay silent invents something.
- The threshold is lowered afterwards to produce output.
- A panel on a trivial change costs more than it can find.
