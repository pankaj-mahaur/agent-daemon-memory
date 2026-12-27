---
name: competitor-profile
description: "Use when you need to research competitors: look up what they charge, who they sell to and how they talk about themselves. Builds dated fact sheets, each claim marked seen or inferred."
argument-hint: "[competitor addresses] [quick|deep] [focus]"
---
# Competitor profile

One file per competitor with the same headings, so they can be compared, and so you know which lines are fact.

## When to use

- You need to know who competes with you, what they charge and how they talk.
- Pages, sales material or positioning need facts.
- A profile has gone stale.

## Not for

- The public comparison page. Use <<item:competitor-pages>>.
- Deep mining of what customers say.
- Studying one product flow. Use <<item:competitor-teardown>>.
- Sizing or studying a market as a whole when no competitor profiles are wanted.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | quick or deep per competitor |
| scope | public sources |
| roles | none |
| gate | plan |
| isolation | none |

1. Read positioning notes, earlier profiles and any earlier teardown first. Confirm any known addresses, your product in one line, depth and focus. If these are given, proceed.
2. If the user does not know who else is in the market, or wants more names, find them first: search for the problem and the product category as a buyer would word it, then check comparison and directory pages and alternatives named in reviews. List each candidate with its address, where you found it, and whether it serves the same need for the same buyer or is only a substitute. Let the user pick which to profile; say the list may be incomplete.
3. Pick depth. Quick: home and pricing pages, giving audience, positioning, price and takeaway. Deep: also features, about, customers, integrations, release notes, blog, review sites and search figures. Go deep for three or fewer or on request; with more than ten, do the five most relevant first.
4. Find pages through the site map or navigation; pricing may hide under "plans". Save raw page text first, in a folder per competitor and capture date, never overwriting an older one.
5. Extract: headline, promise, main action, proof claims; every tier, billing period, trial, seat or usage quirk, extra cost, contact-sales tier; features in their words; size, age, funding; named customers; release pace and direction.
6. Reviews: rating, count, source, recurring praise and complaints, a few short quotes without names.
7. Traffic and keyword figures only from a tool or export the user has, with tool and date, labelled estimates. Otherwise write "not measured".
8. Tag each claim SEEN (named page, date) or INFERRED (your reading). For a company's own claim, SEEN covers only that the claim was published: word it as the company's own claim and do not repeat it as fact. Audience, weaknesses and anything internal are usually inferred. A price with no capture date is incomplete.
9. Check big claims against other signals: a huge customer count with a tiny footprint gets a flag.
10. Write each file: header (address, date, depth), at a glance, positioning, product, pricing, customers, search and content, strengths and weaknesses with evidence, implications, sources. Under an Implications heading put where they beat you, where you beat them, openings and threats, each marked INFERRED.
11. Only then the summary: one paragraph on the field, a table with identical metrics for all, a two-axis map with axes chosen for this market, 3 to 5 observations, gaps.
12. Keep tiers, audience and complaints in one data file such as `competitor-data.yml`; look for one first.
13. On an update, re-check pricing first, then releases, then search figures, and append date, change and source.

## Market scan chain

For a whole scan: first a flow teardown with <<item:competitor-teardown>> if one is needed, then the profiles, then hand the summary to positioning work.

## Stops

- A page is blocked or empty: record "not seen", never "they have none". A script-rendered page may need a real browser.
- Site terms or a login bar the way: leave it, and list it as unseen.

## Done means

- A dated file per competitor, raw captures kept, and the summary table.
- Each claim is tagged; unknowns such as revenue or churn are stated as unknown.
- Offer any durable lesson about this market at wrap-up.

## Failure modes

- Writing from memory: offers change often, so look again.
- A different set of metrics per competitor, which makes the table useless.
- Understating their strengths, so the plan built on it is wrong.
