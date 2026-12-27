---
name: seo-sweep
description: "Use when a website has lost organic search traffic or rankings, or has SEO problems across many pages, for example after a migration, redesign or long neglect. Audits the whole site, fixes the issues in approved batches and re-checks each fix."
argument-hint: "[site or repo] [goal]"
---
# SEO sweep

Audit, agree a plan, fix in batches, prove each fix closed.

## When to use

- A relaunch, migration or long neglect has left search problems across the site.
- You want them repaired, not only listed.

## Not for

- An audit with no changes.
- One new landing page, one known kind of fix, or conversion work.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain with a re-check loop |
| size | the whole site, in chunks |
| scope | pages and templates you can edit |
| roles | none |
| gate | plan before any edit; per-action for release |
| isolation | branch or staging copy |

1. Scope, read only. Read existing project notes first. Get the goal search should serve, priority pages and queries, recent changes, search console and analytics access, and how releases work. Save a baseline: address list, expected against indexed count, traffic and query export, field speed data. Without it nothing can be shown to have improved.
2. Audit without changing anything, in this order: crawling and indexing; technical base (use <<item:technical-seo-checklist>>); internal links and structure; page intent (one main intent per address, no two pages competing); content quality and freshness; structured data; visibility in AI answers only if the goal includes it.
3. Write one findings list: id, problem, affected addresses, how it was seen, impact, effort, proposed fix, how the fix will be proven. Mark guesses as guesses.
4. Rank: crawl and index blockers, then high impact with low effort, then the rest. Group into chunks that touch one area and can be undone together. Business choices (which crawlers to allow, merging or removing pages) go to the user.
5. Show the ranked chunks and wait for approval. Facts, prices and claims in rewritten text come from the user or an existing source.
6. Fix one chunk at a time on a branch or staging copy, saving the original crawl rules, redirect rules and templates. An address change ships its redirect, internal links, canonical and sitemap entry in the same chunk. Run {test command}. A reviewer who did not build it checks the chunk. The user releases to {deploy target}.
7. Structured data: mark up only what the page visibly shows, only types the engine still shows results for, and validate the rendered page with its rich result test and a schema validator. Do not promise FAQ rich results: Google stopped showing them in May 2026.
8. Generated pages only on request, and only if each has real demand, its own accurate and permitted data with a way to stay current, a unique title, and a link from the site. A person reviews a sample before release; start with a small batch and watch indexing. Swapping a place name into one text is a doorway page; do not build it.
9. Re-audit: repeat the exact check that found each item on the deployed or staging page. Closed needs that evidence; still failing means reopened. Look for new damage too: redirect chains, lost links, blocked pages.
10. Report closed, open and deferred with reasons, the before and after figures measurable now, and a date to check indexing and ranking again, since those take weeks.

## Stops

- The user does not approve the plan: stop after step 4 and hand over the findings.
- A chunk fails twice for the same reason: stop and report.
- The re-audit passes for every approved item: finished.

## Done means

- Each approved item is closed with evidence or listed with why not.
- Deferred items are in the report or {issue tracker}.
- Offer site-specific lessons at wrap-up.

## Failure modes

- A plain fetch runs no scripts, so markup looks missing and gets added twice. Render the page first.
- One huge change: a later traffic drop cannot be traced or undone.
- Pages removed or renamed with no redirect.
- Promising rankings or traffic.
