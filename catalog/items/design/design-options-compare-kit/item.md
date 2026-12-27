---
name: design-options-compare-kit
description: "Use when you have mockups or design concepts and need a template page that shows them next to each other, helps choose between them and records which one won: criteria table and verdict block."
---
# Design round compare page

One numbered folder per round: one file or subfolder per option, a screenshots folder and one compare page. Look for existing rounds first and take the next number; never overwrite one.

## Fill in

- {round}, {date}, {question}: the one decision this round settles.
- {held}: what is identical in all options (copy, tokens, content, data states, widths, themes). {differs}: what varies.
- {option}: 2 to 5, each with the same fields in the same order.
- {shots}: embedded images, one per width and theme, saved in the screenshots folder as `<option>-<width>-<theme>.png`. Use the same widths, themes and scroll position for every option.
- {criteria}: fix before opening the options, such as clarity of the main action, hierarchy, token fit, phone width, accessibility, build effort, main risk.
- {decider}: who chooses.
- Per card: {one sentence}, {path}, {interaction}, {strength}, {weak spot}, {deviation or none}, {estimate}.
- Table and checks: {option A}, {option B}, {criterion}, {finding}, {browsers and settings}, {list}.
- Recommendation: {two or three reasons}, {runner-up}, {what}, {other option or nothing}, {action}.

Build the page as simple HTML from this skeleton, with the screenshots side by side, or keep it in Markdown and open it in a viewer that renders images. Serve the folder over a local server, open every option in a browser before recommending, and check thumbnails in captures (lazy images can come out blank).

## Skeleton

```markdown
# Round {round}: {question}
Date: {date} | Decides: {decider}
Same in all: {held}
Differs: {differs}

## Verdict (empty until chosen)
Chosen: | Mixed in:
Rejected, one line of why each:
Decided by: | Date:
This does not authorise:
```

One card per option:

```markdown
## {option}
Idea: {one sentence}
Link: {path} | Screenshots: {shots}
Try: {interaction}
Strong: {strength}
Weak: {weak spot}
Differs from the brief: {deviation or none}
Build cost and risk: {estimate}
```

Table and checks. A cell you did not check says "not checked".

```markdown
| Criterion | {option A} | {option B} |
|---|---|---|
| {criterion} | {finding} | {finding} |

Checked: {browsers and settings}
Not checked: {list}
```

Recommendation, about 200 words, in this order:

```markdown
## Recommendation
I would pick {option} (first sentence).
Why: {two or three reasons}
You lose by not taking {runner-up}: {what}
Worth borrowing: {other option or nothing}
Risks and open points: {list}
Next step: {action}, decided by {decider}
```

It is advice; only the verdict block records a decision. Once that is filled in, freeze the folder: option files do not change (fixing a broken link is the exception), and a follow-up is a new round. Add a line with a link to the round in the project's decision log.
