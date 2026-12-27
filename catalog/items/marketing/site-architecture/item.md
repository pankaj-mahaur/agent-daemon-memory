---
name: site-architecture
description: "Use when you ask which pages your website should have, the menu is too crowded, or you must reorganise a messy site without breaking old links. Gives a page tree, URLs, menus and a redirect table."
argument-hint: "[site or repo] [new|restructure]"
---
# Site architecture: pages, menus and URLs

Decide which pages exist, where each one sits, what its address is and what links to it, before anyone builds.

## When to use

- A new site needs a page plan and navigation.
- A grown site has crowded menus, inconsistent addresses or pages nobody can find.
- A large set of new or generated pages needs a place.

## Not for

- Choosing which search phrase each page targets.
- XML sitemaps, crawl errors and other technical search faults.
- Structured-data markup, or building the pages.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | standard |
| scope | project |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Read the project notes first. Ask only what is missing: business, main audiences, top three goals, new or restructure, what hurts now, addresses that must survive, page count, and the five pages that matter most.
2. Restructure only: list every existing page with address, purpose and traffic or value before moving anything. Take addresses from the server, the router or a crawl, not from the menu.
3. Sketch top-level sections from what each main audience comes to do, then add depth only where a section holds too much to scan. Compare with a few sites of the same sort that the user names, and treat their layout as a question to test, not a template.

4. Draw a text tree with an address on every node. Keep it as flat as the menus allow. A drop-down near 20 entries needs another level. Flag any important page more than three clicks from home (a rule of thumb).
5. Specify navigation:
   - Header: only the destinations most visitors need, most important first, a way back home and one clearly marked main action.
   - Large menus: entries grouped by use or audience, a "see all" link, no drop-down inside.
   - Footer: links grouped under themes, not every page.
   - Docs: side menu with the current page marked, foldable sections, previous and next links.
   - Breadcrumbs follow the address path; every segment links except the current page.
   - Small screens: collapsed menu or a bottom bar with a few labelled items; the main action stays visible.
6. Check access: keyboard reaches and operates every menu, nothing opens on hover only, focus is visible, the current page is announced as current, navigation regions have distinct labels, links are real links in the HTML.
7. Set URL rules: lower case, readable words, hyphens, path follows the tree, one trailing-slash policy. Avoid dates in article addresses, numeric ids, query strings for content and two parents for one kind of page.
8. Plan internal links: every page has at least one inbound link, link text names the target, key pages get the most. Group topics as a hub that links its pages, each linking back. Add a link where a reader would want the other page, not to reach a quota. Give generated page sets their own hubs, keep them out of the main menu and watch crawl budget when adding hundreds. Icons in menus carry labels.
9. Draw the sitemap as a top-down Mermaid graph (skeletons: <<item:mermaid-sitemap-templates>>). Mark new, moved and removed pages with a word as well as a colour; use dashed edges for cross-links.

```text
graph TD
  home["/"] --> features["/features"]
  home --> pricing["/pricing"]
  features --> reports["/features/reports (new)"]
  reports -.-> pricing
```

10. Deliver, after the user agrees the tree:
    - page tree with addresses
    - sitemap graph
    - table: page, address, parent, navigation place, priority
    - navigation spec
    - linking plan with hubs, cross-links and orphans
    - restructure only: a redirect table with one outcome per old address: kept, redirected to the new address, or gone on purpose with the reason. Use a permanent redirect for each changed address, straight to the final page, not through another redirect

## Stops

- Goals or audiences are unknown and the user cannot say: stop, since a tree built without them is guesswork.
- A removed page has no sensible replacement: ask what it should become rather than pointing it at the home page.
- Changing live routes or redirects is outside this plan; ask first.

## Done means

- Every old address has one outcome in the redirect table: kept, redirected to a new address, or gone on purpose with the reason.
- No planned page is an orphan, and breadcrumbs match addresses.
- Count check: old addresses equals kept plus redirected plus gone on purpose.
- Any lesson worth keeping was offered at wrap-up.

## Failure modes

- A restructure ships without redirects: bookmarks break and search value is lost. This is the costliest mistake here.
- The plan mirrors the organisation chart instead of what visitors look for.
- The phone menu is designed last and cannot hold the tree.
- Menu links exist only through script, so crawlers may miss them.
