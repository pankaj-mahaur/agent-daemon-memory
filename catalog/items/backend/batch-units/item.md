---
name: batch-units
description: "Use when each of about 5 to 30 bios, pictures, posts, pages or records needs the same rewrite or resize to one standard, none skipped and no drift. Three-unit pilot first, then a verdict each."
argument-hint: "[folder or list] [rule]"
---
# Batch units

One rule, many units. Prove the rule on three, get a yes, then run the rest and account for every unit.

## When to use

- "Do this to all of these": rewrite product descriptions, resize or retag images, add one header block to many posts, reformat records.
- Each unit can be done without seeing the result of another.

## Not for

- One or two units. Do them directly.
- Units that depend on each other or need one judgement across the whole set.
- Code changes across a repository. That needs a code migration with builds and tests.
- Far more than 30 units. Split the set, or write a script.
- Publishing or sending in the same pass.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | 5 to 30 units |
| scope | one set, one rule |
| roles | none |
| gate | plan (the pilot), per-action for paid calls |
| isolation | workspace |

1. Build the unit list from where the units live (folder, sheet, export), not from memory. Give each an id, an input and an output path. State the count.
2. Write the rule once: what changes, what stays exactly as it is, and a done test you can judge by looking (length limit, required fields, file size, naming, no facts beyond the source).
3. State the cost line before any work: units, calls per unit, total, paid services. Set a cap on both units and calls, with room for one retry each.
4. Write outputs to a new folder, never over the source. Save the rule with them. If the folder already holds results, skip a unit only if its output was made under the current rule and passes the done test; otherwise list it for redo.
5. Pilot three units that differ: a typical one, the messiest, and an edge case such as missing data. Show each before and after.
6. Stop and wait for a yes. If the rule changes, redo the pilot and any finished units.
7. Run the rest under the same rule. With parallel helpers, run at most 4 at once. Each brief carries the rule, its unit ids, its own output paths and what is off limits.
8. Open every output and apply the done test yourself. A helper's "done" is not evidence. Mark OK or FAIL with a one-line reason.
9. Retry a FAIL once with a corrected input. A second failure stays FAIL. If several units fail the same way, stop the batch and fix the rule.
10. Report:

```text
unit | OK / FAIL / SKIPPED | note
total: <ok> + <fail> + <skipped> = <starting count>
cost: <calls used> of <cap>
not done: <units and why>
```

## Stops

- The pilot has no yes yet.
- The cap is reached: say how many units remain.
- The same failure shows up in three units.
- A unit needs information that is not in its input: mark it FAIL, do not fill the gap.
- The next action would overwrite, publish, send or delete.

## Done means

- Every unit on the starting list has a verdict, and the totals add up to that count.
- Each OK was checked by opening the output.
- Sources are unchanged.
- Any lesson worth keeping was offered at wrap-up.

## Failure modes

- A pilot of the three easiest units proves nothing.
- A rule changed midway, with old outputs kept, leaves two styles in one set.
- Pages that are one template with swapped words add nothing. For published pages, require something true and specific to each unit, or make fewer.
- A helper that reports failure may still have written files. List the output folder before rerunning it.
- Stopping quietly at the cap reads as complete.
