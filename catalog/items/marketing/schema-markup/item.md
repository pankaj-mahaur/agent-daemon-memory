---
name: schema-markup
description: "Use when search results show no stars, price or breadcrumbs for a page, or structured data reports errors. Picks schema.org types, writes JSON-LD and checks the rendered page."
argument-hint: "[URL or page template]"
---
# Schema markup

Add or repair JSON-LD so that it matches the page and passes validation. Valid markup never guarantees a rich result or a better rank; say so.

## When to use

- A page type has no structured data, or a validator or search console reports errors.
- A rich result disappeared or never appeared.
- Someone asks for product, article, breadcrumb, organisation, local business, event or FAQ markup.

## Not for

- A whole search audit, title rewrites or building the page itself.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | light |
| scope | one page or template |
| roles | none |
| gate | plan, review, per-action |
| isolation | none |

1. Read the page as rendered: type, visible content, every existing markup block, where the values come from and which rich result is wanted. A plugin or theme may already emit the type.
2. Choose types:

| Page | Type | Watch |
|---|---|---|
| company, home | Organization, WebSite | the sitelinks search box is gone |
| article | Article or BlogPosting | headline, image, dates, author |
| product | Product | name plus offers, review or aggregateRating |
| app | SoftwareApplication | price and rating only if shown |
| trail | BreadcrumbList | at least two items |
| local business | LocalBusiness | name and address |
| event | Event | name, startDate, location with address |

3. Before promising a rich result, open the search engine's current gallery and that type's page, and note the date. Their required properties are stricter than the vocabulary.
4. Mark up only what a visitor can see. An accordion the visitor can open counts. Never invent ratings, reviews, prices or authors.
5. Write one script block of type application/ld+json. Put several entities in a graph array and link them by id. Use absolute URLs, ISO 8601 dates with offset, exact enumeration URLs and prices as plain numbers with a currency code.
6. Generate it from the data that renders the page, so the two cannot drift. Escape the less-than character in injected values, so data containing a closing script tag cannot break out.
7. Validate the rendered page. A plain fetch misses script-injected markup, so it proves neither presence nor absence. In a browser, parse every JSON-LD block in the live DOM, then run the search engine's rich results test and the schema.org validator.
8. Compare each value with the visible page. Fix errors, then worthwhile warnings.
9. Hand over the JSON-LD, where it goes, the eligibility note with date and the validation results. After release, watch the structured data reports.

Facts that save wasted work, checked 2026-12-24 in Google's documentation:

- FAQ rich results stopped showing in May 2026. Do not sell FAQ markup as a way to get them.
- Star ratings are not shown for an organisation or local business that hosts reviews about itself, including through an embedded widget.
- Product markup added by script can be crawled less reliably for shopping; prefer server rendering where price or stock changes often.

## Stops

- The content to be marked up is hidden or does not exist: decline that part. It risks a manual action.
- You cannot see the rendered page: report the markup as unverified.

## Done means

- Every block parses, validators show no errors and each value matches the page.
- Offer any lesson about this site's templates at wrap-up.

## Failure modes

- Two emitters of the same type with different values.
- Price or availability left stale in markup while the page changes.
- A trailing comma or a leftover placeholder that voids the whole block.
