---
name: seo-audit
description: "Use when search engines do not show your website, competitors outrank it, Google visitors dropped, or it is about to move or relaunch. Read-only SEO audit with evidence, fix and impact."
argument-hint: "[site or page URL]"
---
# SEO audit

Report only; the site is not changed. Every finding says where it was seen, what was seen, the fix and the impact.

## When to use

- Traffic or rankings fell, pages are missing from results, or a launch or migration is near.

## Not for

- Putting dates and owners on new content: <<item:content-calendar>>.
- Building a landing page, mapping keywords to addresses or choosing what to refresh.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | site or single page |
| scope | crawl, technical, page, content, links |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Read the positioning card if present. Ask for the site type, the pages and queries that matter most, site or page scope, recent changes with dates, and access to the search console and analytics. Then settle which case this is; it decides where you look first:

| Case | Answer first | Look at |
|---|---|---|
| hardly found at all | does the search engine hold these pages? | console page report, status, robots rules, noindex |
| visits dropped | which pages, queries, countries and devices, from which day? | console and analytics, beside releases, moves and announced ranking updates |
| others come out ahead | what do the results above answer that this page does not? | the live results for each priority query, beside your page |
| about to move or relaunch | what is there to lose? | addresses with visits or inbound links, then the launch check in the file below |
| no symptom | which pages would hurt most if they vanished? | those pages, then the sample in the file below |

2. Write the likely explanation as a sentence that could be wrong, then test it on two groups: pages that suffer and pages that do well. A fault both groups share does not explain the difference; report it as a finding, not as the cause. For a drop, the change must also come before the start date. Without console data, say the cause cannot be established.
3. Cover the rest of the scope, so that one good explanation does not hide a second problem.

| File | Read when: |
|---|---|
| references/checks.md | running the audit |

   On a page that search engines cannot reach or index, record that and leave its wording for later.
4. Say which view each finding comes from, because they can disagree:
   - **sent**: the HTML the server returns;
   - **rendered**: the page after its scripts ran, in a browser, a rendering crawler or a rich result test;
   - **held**: what the console says the search engine has.

   "Missing" needs the rendered view: a tag or structured data absent from the sent HTML may be added by a script. Without that view, write "unverified". Present only when rendered is a finding of its own: the page relies on scripts. For the sent view, run this and read the last status, title, meta description, canonical link and any JSON-LD; a bot block or a status other than 200 says nothing about the page:

```text
curl -siL "URL"
```

5. Weigh each finding by what it holds back: how many pages, how much they matter to the goal, and how sure you are (tested, likely, unverified). A small fault in a template can outweigh a bad one on a single page.
6. Report. Open with the answer to the question of the case, in two or three sentences, with how sure you are. Then list the findings by impact, each with place, view, what was seen, fix, effort and impact. Mark the ones to do first: whatever keeps priority pages out of the index, then small fixes with a wide effect. Add a "leave alone" list of things that look wrong and are not worth the work, with the reason. Close with what was not checked and the date of any threshold used.

## Stops

- No URL, files or export to look at: ask. No advice about an unread page.
- Changes to the site, robots file or console are your action.

## Done means

- The question of the case is answered, or the report says what is missing to answer it.
- Each finding has a location, evidence, a fix and an impact.
- Unchecked areas are listed.
- A lesson worth keeping was offered at wrap-up.

## Failure modes

- A generic checklist with no locations.
- Naming the first fault found as the cause, when pages that rank well have it too.
- Inventing volumes, percentages or studies.
