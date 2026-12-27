---
name: ai-citation-patterns
description: "Use when writing or reworking a page so AI answers can quote it: patterns for definitions, steps, comparisons, evidence and trust signals."
---
# AI citation patterns

Content blocks that are easier for an answer engine (AI search or chat that cites sources) to lift and attribute. Nothing here guarantees a citation, and engines change often.

Last checked: 2026-12-24. Review every three months.

## The base block

1. Use a real reader question, close to their wording, as the heading.
2. Answer in the first sentences under it.
3. Make the passage stand alone: name the subject, with no "this" or "as mentioned above". Copy it into a blank page; it must still make sense.

A paragraph of roughly 40 to 60 words is a working habit, not a published engine rule.

```text
## What is [term]?
[Term] is [category] that [does what]. It is used for [purpose].
Unlike [nearest thing], it [difference].
```

## Block by question type

| Reader asks | Block | Must have |
|---|---|---|
| What is it | definition | what it is, what for, how it differs from the nearest thing |
| How do I | numbered steps | one action per step, one line on the result |
| A or B | table, then verdict | same criteria for both; who should pick which |
| Is it good | pros and cons | real downsides |
| Short recurring questions | question and answer pairs | questions people do ask |
| Which is best for [use] | list | stated criteria, same fields for each entry |

## Evidence blocks

```text
[Claim]. [Figure], from [source, linked], [date].
That means [what follows for the reader].
```

- Link the original study, not a summary of it.
- A quote comes from a real named person with their role, used with permission or from a public record.
- Put the date and source next to the figure, not in a footer.

## Trust signals

- A named author with relevant background.
- Visible publish and update dates.
- How you got your figures.
- First-hand data or detail that other pages lack.

For health, money or legal topics, also cite primary sources, state the scope and date, name the qualified reviewer and say it is not personal advice.

## Make it reachable

- The text is in the served page, not only drawn by script, and not behind a login or form.
- Your crawler rules allow the engines you want to cite you. Search crawlers and training crawlers often have different names, so read each vendor's current documentation. A blanket block on AI bots can remove you from answers you wanted.
- Structured data may help machines read the page. It must match the visible text.

## Check the result

Ask your questions in the engines you care about. Note which pages are cited and compare their blocks with yours. Answers vary between runs, so ask more than once and repeat on a schedule.

## Where it goes wrong

- Repeating search words or padding.
- Figures or quotes with no source, or invented.
- A new update date on unchanged content.
- A wall of question pairs nobody asks.
- Chopping a page into blocks that read badly to people.
- Promising a lift from a published study. Results depend on its setup.
