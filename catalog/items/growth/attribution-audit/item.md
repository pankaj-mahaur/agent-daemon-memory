---
name: attribution-audit
description: "Use when reports show much direct or unassigned traffic, split campaign names or your own site as a referrer. A read-only check of where credit goes, ending in a printed fix list."
argument-hint: "[property or export] [date range]"
---
# Attribution audit

Read only. Find where traffic and conversions get the wrong origin, and hand over a fix list. Change nothing in analytics, tags, the site or ad accounts.

## When to use

- A large share of sessions or conversions shows as direct, unassigned or other.
- One campaign or source appears under several spellings.
- Your own domain, a payment page or a login page gets conversion credit.
- Budget is about to move between channels, or a redirect, domain, checkout or consent banner changed.

## Not for

- Designing events, event names or the UTM convention itself. Audit against the convention you have, or say there is none.
- Search ranking or page conversion problems.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | one property, the conversions that matter |
| scope | 28 to 90 days of reports or exports |
| roles | none |
| gate | none for reading; any change goes on the list instead |
| isolation | read-only access or exported files |

1. Fix the scope: property, date range, the conversions that count, the channels actually run (ads, email, social, partners, QR codes, apps). Read project notes first. Without access, ask for exports.
2. Record the baseline: sessions and conversions by source and medium, and the share that is direct plus unassigned.
3. List the links you control: emails, ad destinations, social bios and posts, partner links, QR codes. Mark each tagged or not. Then, with the user's agreement because test visits are recorded in analytics, follow one of each kind through every redirect and shortener and check the tags survive on the landing address. Never click a live ad, which costs money and counts as an invalid click: open its destination address with the tags added by hand. Use an obvious test campaign value and note the time, so those sessions can be excluded. This is the cheapest check and catches the most.
4. Tag coverage: flag direct or unassigned traffic that lands on campaign pages around send or launch times, and paid clicks that arrive with neither campaign tags nor the ad platform's click ID. Some direct traffic is real (typed or bookmarked), so do not treat all of it as broken.
5. Naming drift: group source, medium and campaign values that differ only by case, separator or synonym (Email, email, e-mail). Give each group one canonical value from the register of tagged links. Flag personal data in any parameter.
6. Self-referrals: list referrers that are your own domains or subdomains, payment processors, identity providers, booking or form hosts. For each, name the likely cause: no cross-domain measurement, host not in the unwanted-referrals list, a redirect that drops the query string, or campaign tags on internal links (these restart attribution).
7. Channel grouping: for every source and medium pair with real volume, note the channel it lands in. In GA4 a pair that matches no rule falls to Unassigned; a known search or social source can still set the channel when the medium is odd. Referral expects `referral`, `app` or `link`; affiliates expect `affiliate`; a paid-style medium (contains `cp`, is `ppc` or `retargeting`, or starts with `paid`) with a recognised source gives Paid Search, Paid Social and so on; with an unknown source it gives Paid Other. Check the current table in the tool's documentation.
8. Data quality: two containers or tags firing the same event, conversions that do not fire or count twice, internal and test traffic not filtered, and consent settings that drop or model data. Report consent effects; never suggest bypassing consent.
9. Print the report. Per finding: evidence (values, sessions, share, dates), which decision it can distort, the fix, who applies it, how to verify. Order by share of conversions affected, then traffic. Old data is usually not rewritten, so give the date from which each fix will count.

In GA4 the unwanted-referrals list sits under the web stream's tag settings and holds at most 50 entries (checked 2026-12-24). Treat it as applying from now on.

## Stops

- No access and no export.
- Too few conversions in the range to support a conclusion: say so.
- Going further needs a change: list it and stop there.

## Done means

- Every controlled link is marked tagged or not, and every variant has a canonical value.
- Each self-referrer has a cause; each large pair has its channel.
- The fix list is printed with a check for each item, beside the baseline unattributed share.
- Nothing was changed. Offer site-specific lessons at wrap-up.

## Failure modes

- Renaming values in reports while the live links still send the old ones.
- Comparing periods on both sides of a tracking or consent change.
- Forcing two tools to agree: they count and attribute differently.
