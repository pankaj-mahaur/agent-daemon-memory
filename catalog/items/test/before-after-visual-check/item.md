---
name: before-after-visual-check
description: "Use when a style, layout or copy change must be shown not to break other widths, pages or languages. Compares screenshots of the live version and your local preview into a table for the pull request."
argument-hint: "[pages or states] [live address]"
---
# Before and after visual check

Prove a change did what was meant and nothing else, with matched screenshot pairs.

## When to use

- A style, layout or copy edit could affect other widths, pages, themes or languages.
- A reviewer needs visual proof on a pull request.

## Not for

- Exploratory functional testing of an app.
- Judging a new design that has no earlier version to compare with.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | standard |
| scope | the pages and states the change can touch |
| roles | none |
| gate | per-action for posting images on the pull request |
| isolation | branch or staging copy |

1. Before editing, write the scope: pages and states, widths (for example 390, 768 and 1440), locales, themes, and where a change is intended.
2. Set up the shots before taking any. Use the project's own browser test tool or any headless browser driver, and any image comparison tool that outputs a difference image and a changed-pixel count. Make them repeatable: same browser, viewport and pixel ratio, fixed data and random seed, fixed clock if dates show, animations off or settled, fonts loaded. Scroll through the page first so lazy images and reveal effects run, then return to the top.
3. Capture "before" from what ships now, on {deploy target}. If that cannot be used, build the unchanged {default branch} and say that is what "before" means. If you have already edited, the live version is still a valid "before" until you deploy; otherwise build the unchanged branch in a separate working copy.
4. Capture "after" from a local preview, same widths and states. First confirm the preview serves your new build, for example by finding a changed rule or string in what it sends. A stale server gives a perfect match.
5. Diff each pair by pixels. Outside intended areas the difference should be zero. Explain each other region as intended, a defect, or not from this change (with the reason). When live and preview differ in data or in unreleased changes, also build the unchanged {default branch} locally with the same data, and use that pair against your preview for the zero-difference proof. Separate noise (live content, ads, time) by fixing the data or masking that region and saying so, never by raising the tolerance until it passes.
6. Open every image and answer: anything cut off or overflowing? all important content present? text readable and unclipped? intended change visible? other theme as good?
7. For text changes, check each locale for longer strings that wrap or overflow, and that search or filtering still works there.
8. Force hard states (empty, error, success) in a scratch copy, then delete the copy.
9. Check the console on the "after" run.
10. Fix, shoot again, and stop tuning once the checks pass.
11. Build the table, look through every image for personal data, then post it on the pull request after the user agrees:

```text
page or state | width | before | after | verdict (unchanged, intended, defect, not from this change and why)
Before taken from:
Not covered:
```

## Stops

- A state needs a real form submit or action on the live site: stop before submitting.
- No honest baseline can be had: say the check proves nothing about change, and report "after" only.
- A screenshot shows live personal data: mask or retake before it is shared.

## Done means

- Every page, width, locale and theme in scope has a pair or is listed as not covered.
- Every non-zero difference has a verdict, and no defect is left open unreported.
- Each image was looked at, not only saved.
- A capture trap worth remembering is offered at wrap-up.

## Failure modes

- The pair differs in width, pixel ratio or scroll position and everything lights up in the diff.
- A hidden or background tab does not run animation frames, so content is captured in its start state.
- One width is called verified.
