---
name: technical-seo-checklist
description: "Use when pages are not indexed or not showing in Google, or for a technical SEO check around a migration: robots.txt, noindex, canonicals, redirects, sitemaps, hreflang, Core Web Vitals."
---
# Technical SEO checklist

Figures marked "official" were verified on 2026-12-24. Recheck them before relying on them later. Everything else is common practice, not a published limit. Work top down: crawl, index, then speed and text.

Live checks are read only. Try changes to crawl rules, redirects or noindex on a staging copy of {deploy target}, with the original saved.

## Crawl

- The crawl rules file (robots.txt) exists, names the sitemap, and blocks neither pages that should rank nor the script and style files needed to render them.
- No important page is orphaned; aim for about three clicks from the home page.
- Internal links resolve.
- Large sites: filter and parameter combinations are contained, session ids stay out of addresses, and endless scroll has real paged links.

## Index

- Compare the addresses that should be indexed with the search console's page report. A site: query is only a hint.
- No important page sends noindex in a tag or a response header.
- Official: noindex works only if the page may be crawled. Blocking it in the crawl rules hides the noindex, and the address can still appear in results.
- Missing pages return 404 or 410, not 200 with a "not found" message (soft 404).

## Canonical

- One form: https, one choice on www, one trailing-slash rule, one letter case.
- Unique pages name themselves. No loops, and no canonical pointing at a redirect, error or blocked page.
- Inner pages do not inherit the home page's canonical from a site-wide setting.
- Page 2 and later of a list name themselves, not page 1.
- Sitemap, internal links and canonicals agree.

## Redirects

- Lasting moves use 301 or 308; 302, 303 and 307 are treated as temporary (official).
- No loops; link to the final address. Keep chains to two hops at most.
- After a migration, map each old address to its closest new page, not everything to the home page. Check titles, canonicals, crawl rules and sitemap on the new pages.

## Sitemap

- Only canonical, indexable, 200 addresses, written in full.
- Official: at most 50,000 addresses or 50 MB uncompressed per file; beyond that, split and add an index file.
- Official: Google ignores priority and change frequency, and uses last-modified only when it is consistently accurate. Submitting is a hint.

## Speed

Official core web vitals, "good" at the 75th percentile of real page loads, mobile and desktop judged separately:

| Metric | Good |
|---|---|
| Largest contentful paint (LCP) | 2.5 s or less |
| Interaction to next paint (INP) | 200 ms or less |
| Cumulative layout shift (CLS) | 0.1 or less |

Field data decides. A lab run only helps find the cause: slow server response, a hero image that is heavy or discovered late, render-blocking files, heavy script on interaction, no reserved space for images or banners, font swaps, missing caching.

## Mobile and security

- Indexing uses the mobile version: same content, links and markup as desktop.
- Viewport set, no sideways scroll, tap targets large enough.
- https everywhere with a valid certificate, permanent redirect from http, no mixed content.

## Addresses and images

- Readable, lower case, hyphenated, stable, no needless parameters.
- Meaningful images have alt text, modern formats and responsive sizes. Lazy load below the fold only, never the hero.

## Languages and regions

Only for sites that have them.

- Language alternates (hreflang): each version lists itself and every other; links that do not point back are ignored.
- Codes are a language, optionally a region (GB, never UK). A region alone is invalid. Add an x-default entry.
- Each language page is its own canonical and has its own address. Do not switch content by visitor location or browser language.
- Some frameworks omit the page's own entry: read the rendered output, not the setting.

## Titles and descriptions

- One unique title and description per page, one clear main heading.
- Official: no length limit, but both are cut to fit the screen. About 50 to 60 and 150 to 160 characters are working targets.

## Traps when checking

- A plain fetch runs no scripts, so script-added tags and markup look absent. Render the page before reporting them missing.
- Blocking a page in the crawl rules does not remove it from results.
- A good lab score is not a field pass.
- Google stopped showing FAQ rich results in May 2026 (official). Do not recommend FAQ markup to get them.

## Official pages

Where each "official" figure comes from, by page name: web.dev "Web Vitals"; Google Search Central "Block Search indexing with noindex", "Redirects and Google Search", "Build and submit a sitemap", "Influencing your title links", "Control your snippets" and the FAQ structured data page.
