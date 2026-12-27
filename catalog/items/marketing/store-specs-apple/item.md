---
name: store-specs-apple
description: "Use when you need Apple App Store limits: name, subtitle, keywords, promotional text, screenshots, previews, custom pages, and which fields search reads."
---
# Apple App Store listing specs

Read when: you are filling or checking an Apple App Store listing.

Checked 2026-12-24 against Apple's developer and App Store Connect help. Review every 90 days, and whenever a submission is rejected for a limit. If today is more than 90 days later, say the values need rechecking. Apple only.

## Text fields

| Field | Limit | Searched | Notes |
|---|---|---|---|
| App name | 2 to 30 characters | yes | after review, change with a new version or when status allows |
| Subtitle | 30 | yes | |
| Keywords | 100 bytes | yes | hidden; one Apple page says 100 characters, so count bytes: non-Latin text fits fewer |
| Categories | primary, optional secondary | yes | games get up to two subcategories |
| Description | 4000, plain text | not listed | required |
| Promotional text | 170 | no | editable without a new submission |
| What's new | 4000 | not listed | not on the first version, required after |

A support URL with real contact details is required, and a privacy policy URL for iOS and macOS.

Apple describes ranking as text match on name, subtitle, keywords and primary category, plus behaviour (downloads, ratings, reviews).

## Keyword field rules

- Commas without spaces (spaces inside a phrase are fine); each keyword longer than two characters.
- Do not repeat words from the name, subtitle or category; singular and plural count as duplicates.
- Skip filler such as "app" or "game" and special characters not part of your brand.
- No competitor names, others' trademarks, celebrity names or unrelated terms; a common cause of rejection.

For each draft field, count characters (bytes for keywords), mark searched or not, and flag anything over.

## Screenshots

- 1 to 10 per device size; jpeg or png; no transparency.
- Required: medium iPhone with Dynamic Island (portrait 1179x2556 or 1206x2622), and 13 inch iPad (2064x2752 or 2048x2732) if the app supports iPad.
- Large iPhone sizes, not the required set: with Dynamic Island 1260x2736, 1290x2796, 1320x2868 (optional); with Face ID 1284x2778, 1242x2688 (needed only if an iPhone app gives no large Dynamic Island shots). Landscape is the reverse.
- iPhone Duo (portrait): outer display 1398x2034, inner display 2007x2853. Required from April 2027 for apps built with the iOS 27.1 SDK or later.
- The mandatory size changes, so confirm it on the spec page at submission.
- Without a preview video, the first one to three screenshots appear in search results.

## App previews

Optional, up to 3 per size and language, 15 to 30 seconds, at most 500 MB, H.264 (mov, m4v, mp4) or ProRes 422 HQ (mov).

## Extras

| Item | Limits |
|---|---|
| Promoted in-app purchases | up to 20; write to name 2 to 30, description 45 (Apple's product page guide still says 35 and 55) |
| In-app events | name 30, short 50, long 120; 15 approved, 10 live; up to 31 days; promotion from 14 days before; searchable |
| Custom product pages | up to 70; own URL; vary screenshots, previews, promotional text; keywords assignable from the approved version; use a unique set for each page |
| Product page tests | up to 3 treatments of icon, screenshots, previews; up to 90 days |
| System rating prompt | up to 3 times per 365 days |

Whether text inside screenshots is indexed is not stated on the pages checked; do not claim it.
