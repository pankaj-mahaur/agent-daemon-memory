---
name: content-refresh
description: "Use when older pages lose visits, carry old facts or compete with each other. Decides keep, refresh, rewrite, merge or retire from evidence, makes the edits and sets a date to check the effect."
argument-hint: "[pages or folder] [performance export]"
---
# Content refresh

One decision per existing page, with evidence, then the edit and a later check.

## When to use

- Posts or pages lose visits, show old figures or no longer match the product.
- A list of weak or thin pages is waiting.
- Two pages fight for one query.

## Not for

- New pages, technical site audits or line editing.
- A full map of queries to pages. Use <<item:keyword-map>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | the pages in scope |
| scope | published pages |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Read positioning notes and any change log or keyword map.
2. List each page: address, title, main query, published and last real update. Add what the user has: clicks, impressions, position, conversions, inbound links. Compare like periods, such as the last 3 months with the same months a year earlier. Missing numbers are "unknown".
3. Before blaming the content, rule out: not indexed or blocked, wrong canonical, a redirect or template change, broken tracking, a site-wide fall, a changed results page. If one of these explains the drop, report it as the action for that page, fix it first and leave the content alone until it is measured again.
4. Check each page: figures over about a year old, features, prices or positioning changed, dead links, newer rivals, whether the format still fits what searchers want, voice.
5. Give one action and its reason.

| Action | When |
|---|---|
| keep | accurate and performing |
| light refresh | only figures, links or dates are old |
| refresh | message holds, detail and examples are old |
| rewrite | angle, audience or search intent moved |
| merge | two or more pages serve one intent: keep the strongest address, move unique material in, permanently redirect the rest, point internal links and the sitemap at the kept address |
| retire | no visits, links or business use: redirect to a close match, else return gone; update internal links and the sitemap to match |

6. Order by value: earners now falling, converting pages, pages just off the first results, then the rest. Agree the table with the user before editing; every merge or removal needs its own yes.
7. Refresh in passes: dates and examples; every claim and link re-checked (unverifiable ones removed or marked); voice; new reader questions; newer real proof; headings, tables and structure.
8. One change set per page, old copy kept, before and after noted. Keep the address unless merging. Change the visible update date only when content really changed.
9. Log in the existing log, or `seo-change-log.md`: date, address, action, change, baseline figures, review date 6 to 8 weeks out.
10. Give the user the re-crawl request and sitemap step to run; publishing and submitting are theirs.
11. At the review date compare with the baseline and the site trend: better, same or worse, and the next action.

## Stops

- No performance data at all: judge accuracy only and say ranking effects are unknown.
- A page with inbound links or conversions is up for retirement: show them and wait.

## Done means

- Every page in scope has an action, a reason and a log row with a review date.
- Offer any lesson about what moved at wrap-up.

## Failure modes

- Redirecting everything retired to the home page.
- Heavy edits to a page that ranks well and performs.
- Removing a low-traffic page that brought sales or links.
- Calling success after one week, or on a seasonal swing.
- Judging structured markup from raw HTML: script-added markup is missed, so check the rendered page.
