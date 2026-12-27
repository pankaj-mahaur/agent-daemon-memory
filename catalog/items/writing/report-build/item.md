---
name: report-build
description: "Use when survey results, benchmark numbers or analysis findings must become a written report with charts and graphs, as a PDF printout, a web page or one file. Each number is checked."
argument-hint: "[data, analysis or report to fix]"
---
# Report build

A report is read without you beside it, so it leads with findings and each number can be rerun.

## When to use

- A dataset or analysis has to become a report with charts.
- The report will be embedded in a host page, shared as one file or printed.

## Not for

- Something you present from slides. Use <<item:slide-deck>>.
- Only answering a question from data. Use <<item:data-analysis>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | full |
| scope | brief |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Questions first. List what the report must answer, which data answers each, and what is missing. Agree the list before drawing a chart.
2. Structure. Findings first, method last, one job per section.
3. Numbers. Draw charts from the data rows. For each number keep a check query (row count, or a total against a known figure). A number with no query is flagged and not published. Each chart gets a source line and a text alternative.
4. Embed contract, only if a host page will hold it. Ask the host for its chart library, tokens, fonts, wrapper class and init signature.
   - A fragment, not a whole page, in one wrapper element.
   - Every selector scoped to the wrapper, custom properties declared on it, ids and classes prefixed.
   - init(root, options) queries only inside root and returns a cleanup that destroys every chart and listener.
   - No own navigation, fixed header or external script tags; the host supplies the chart library. Images are real files.
   - One mobile-first markup, not separate desktop and mobile trees.
5. Preview in a harness that imitates the host's surrounding layout, at phone width and in print. Passing standalone proves little.
6. If it breaks only inside the host, check in this order:
   - Your unlayered styles beat the host's layered utility classes. <<item:css-cascade-traps>> has more.
   - Menus or popovers rendered in a portal sit behind a modal and cannot see wrapper tokens.
   - Icon scripts that scan at page load miss injected markup.
   - An inline grid column style beats your media queries: move it to a class.
   - Hidden horizontal overflow on the root breaks sticky navigation; fix the wide child instead.
   - No-wrap text is cut off on phones.
7. Review file. First remove, aggregate or mask sensitive rows: whoever gets the file gets all the data in it, and noindex is not access control. Then inline styles, scripts, the chart library, report data, images and fonts into one HTML file, marked noindex until sign-off, with a print stylesheet. Open it with the network off and see the charts draw. Some mail gateways reject archives that hold scripts, and some also block HTML attachments, so test the route or use an approved file share. The file is for review, not the delivery.
8. Hand off. Name sensitive datasets so the host can put them behind access control. Leave an integrated report as its own module instead of rewriting it in the host's components.

## Stops

- A number that fails its check or has none does not go out.
- Desktop-only markup is reported before hand-off.
- Publishing or sending the report is the user's action.

## Done means

Answer each yes or no.

- Every published number has a check that was run.
- Phone width and print were looked at, or named as not checked.
- For an embed: mounting twice leaves no duplicate charts or listeners.
- Sensitive datasets are listed, and no unmasked sensitive row is in a review file.
- Corrections worth keeping were offered at wrap-up.

## Failure modes

- Charts built before the questions are clear.
- Styles leaking into the host page.
- Charts duplicated after the reader navigates away and back.
