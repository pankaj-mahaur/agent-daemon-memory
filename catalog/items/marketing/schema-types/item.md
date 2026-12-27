---
name: schema-types
description: "Use when choosing structured data for a page or asking if a type still gets a rich result. Table by page type with minimum properties and a dated status."
---
# Structured data types

Read when: you are choosing a type, or someone expects a rich result from markup.

Status checked 2026-12-24 against Google's feature gallery and documentation updates log. Recheck both before relying on a row if time has passed.

## Choose

- Use the type that describes the main visible content. Mark up only what a visitor can see.
- JSON-LD is the recommended format; several types can share one graph with linked identifiers.
- Render it on the server where you can.
- Valid markup never guarantees a result. Do not promise one.

## By page type

| Page | Type and core properties | Rich result |
|---|---|---|
| Home or about | Organization: name, url, logo, profile links, contact (none strictly required) | feeds how the organisation shows |
| Article or news | Article or subtype: headline, image, dates, author (recommended only) | yes |
| Product | Product: name plus offer, review or aggregate rating; shop listings need more (image, price, currency, availability) | yes |
| App | SoftwareApplication: name, offer price, rating or review | yes |
| Breadcrumb trail | BreadcrumbList: position, name, link | desktop only since January 2025 |
| Physical business | LocalBusiness or subtype: name, address (hours, phone, geo recommended) | yes |
| Event | Event: name, start date, location | public, bookable, physical place; online-event properties dropped June 2025 |
| Job | JobPosting: title, description, date posted, employer, location or remote rule | yes |
| Recipe | Recipe: name, image | yes |
| Video | VideoObject: name, thumbnail, upload date | yes |
| Forum thread | DiscussionForumPosting: author with name, publish date, and text, image or video | yes |
| One question, user answers | QAPage with a main Question: name, answer count, at least one accepted or suggested answer with its text | yes |
| Author profile | ProfilePage: main entity Person or Organization with a name | yes |
| Course list | Course (name, description) in an ItemList (position, unique URL); at least three courses | yes; the course info result was removed |
| Paywalled content | Article or other CreativeWork type: isAccessibleForFree false (mark paywalled sections with hasPart and a class selector) | no visual result of its own; tells Google the hidden text is paywalled, not cloaked |
| Books from a large provider | Book actions, sent as a feed after an interest form | limited to providers with a wide selection |
| Rated item | Review or AggregateRating | only some item types; not reviews a business publishes about itself |

Also in the gallery: carousel, education Q&A, employer aggregate rating, image metadata, math solver, movie, speakable, vacation rental, dataset (used by dataset search, not main search).

## No rich result now

The vocabulary may stay valid, but expect nothing visual:

- FAQPage: removed May 2026.
- HowTo: removed 2023.
- Sitelinks search box: removed November 2024.
- Course info, estimated salary, learning video, special announcement, vehicle listing: removed 2025.
- Practice problem: removed January 2026.
- Claim review: being phased out of Google Search; the Factcheck Explorer tool still uses it.

## Before shipping

Confirm the required properties on the type's own documentation page, run the rich results test and the vocabulary validator, and remember that a clean validator does not mean eligible. Invented ratings or hidden content risk a manual penalty.
