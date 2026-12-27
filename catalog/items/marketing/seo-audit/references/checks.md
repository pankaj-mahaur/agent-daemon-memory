# Checks

Read when: running the audit.

This file says what evidence the audit collects. For rule detail and limits on crawl rules, noindex, canonicals, redirects, sitemaps, speed, mobile and language versions, use the technical SEO checklist if it is available; otherwise check the search engine's official documentation.

## Sample by page template

List the templates the site really has, such as home, listing, detail, article or contact. Open at least one priority page and one weak page of each. A fault in a template is one finding with a count of affected pages, not one finding per page.

For each sampled page, record:

| Question | Evidence |
|---|---|
| Can it be found? | console page report, status code, links that lead to it |
| Is it the version meant to rank? | robots rules, noindex, canonical, sitemap entry |
| Does it work for a visitor? | field speed data, a narrow screen view |
| Does it say what it is about? | title, description, main heading, structured data that matches the visible text |
| Is it worth choosing over other results? | what the top results for its query answer that this page does not |

## Compare across pages

- Expected addresses against indexed ones; note which group is missing.
- Titles or descriptions repeated across pages.
- Two or more pages competing for one query.
- Thin, copied or out-of-date pages that draw no visits.
- Priority pages that few other pages link to.

## Trust and links

- It is clear who publishes the site, who wrote advice pages, what claims rest on and how to make contact.
- Links from other sites that now reach a missing page or a redirect chain (console or a link export).
- A sudden loss of linking sites, if an export shows it.

## Before a launch or migration

- Every old address that has visits or inbound links has a named new address and a permanent redirect.
- Blocks used on staging are gone from the release build.
- Rankings, traffic and indexed pages are exported before the switch, so the effect can be compared.
