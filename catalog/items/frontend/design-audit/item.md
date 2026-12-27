---
name: design-audit
description: "Use when checking a page or section against your design system, rules or mockup before it ships: typed-in hex colours, off-scale font sizes, uneven spacing, faint text."
---
# Design rules audit

## When to use

- A new or changed page or section must be checked against written design rules.
- You suspect raw colours, off-scale sizes or contrast trouble.
- A build must be compared with its design render.

## Not for

- Building or restyling UI.
- Matters of taste with no written rule.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | full |
| scope | the current UI diff, or one named component, page or section |
| roles | none |
| gate | plan for scope; per-action for each fix |
| isolation | none |

1. Load the rules: the project's UI notes and design contract. With no written rules, stop and offer to draft them. Note rules still marked proposed, protected areas and known issues.
2. State the scope and plan in a few lines. A diff means its files and those they directly affect; a section includes its neighbours. Leave unrelated pending work alone.
3. Static pass: search for raw colour values, arbitrary sizes, viewport-sized type, content hidden until animated and clickable `div`s. A hit is a lead, not a finding, until the rule and the element's role confirm it. See references/lenses.md.
4. Live pass: open the right server and route and let intro animations finish. For each unusual class, confirm in the computed style that it was generated and that it wins; if not, use the method in <<item:css-cascade-traps>>. Test each breakpoint just below and above, a short screen, 320 px wide and 200% zoom, with scrollbars visible. Tab through for order and visible focus. Reload with reduced motion on and look for content stuck invisible. Read the console and open an anchor link directly.
5. Measure, do not eyeball: contrast from computed colours, or sampled pixels over images; alignment from element rectangles.
6. With a design render, compare against the rendered image, not the layer tree. See references/render-fidelity.md.
7. Grade each finding: breaks the UI, fails accessibility, off the design system, polish. List findings against proposed rules separately, never as blockers. Cite a known issue by its id unless the change made it worse. A protected area changed without your approval is a blocker.
8. Report `Verified live`, `Measured` (widths, scrollbars) and `Not verified` with reasons. Then each finding: file and line, rule, measured value, fix, and one label: live, measured or read only. If nothing is found, say what was covered.
9. Ask which findings to fix. Change only those, then re-check them.

With helper agents, give one lens to each and merge duplicates.

## Stops

- There are no written rules.
- No browser is available: report the static pass only and say so.

## Done means

- Every finding carries a rule, a value and a label.
- The report says what was not verified.
- Any rule gap or repeat mistake is offered to wrap-up.

## Failure modes

- A list of opinions with no rule behind them.
- Code reading reported as a live check.
- A documented exception reported as a regression.
- Measuring mid-animation, or in a headless browser that hides scrollbars.
