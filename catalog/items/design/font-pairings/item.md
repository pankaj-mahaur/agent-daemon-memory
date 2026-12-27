---
name: font-pairings
description: "Use when choosing fonts for a product, page or poster, or a pairing for a mood or field. Open-licensed pairs with variable axes, fallback stacks, script coverage and what to avoid."
---
# Font pairings

Pick by mood and use, check the script your content needs, then test with real text at body size. No font files ship here.

## Licence and check date

Every family named in the two main tables is listed under the SIL Open Font License, with the axes and scripts shown, in the public Google Fonts source repository (checked 2026-12-24). Before you ship, confirm licence, axes and scripts with the family's own distributor.

## Pairs

Fallback codes are display/body.

### Serif display

| Display | Body | Mood and use | Fallback | Do not use for |
|---|---|---|---|---|
| Fraunces | Inter | warm editorial, magazines | S/SS | long text in Fraunces at heavy weights |
| Fraunces | Work Sans | craft brand, food | S/SS | dense data screens |
| Source Serif 4 | Source Sans 3 | calm, reports and docs | S/SS | loud campaigns |
| Newsreader | Public Sans | news, civic | S/SS | playful brands |
| Newsreader | Inter | essays, blogs | S/SS | posters |
| Libre Baskerville | Karla | classic, books and law | S/SS | small UI labels in the display face |
| Lora | Figtree | gentle, health and education | S/SS | technical tools |
| Playfair Display | Source Sans 3 | luxury, fashion | S/SS | display face under 24 px |
| Playfair Display | Lora | literary, invitations | S/S | app interfaces |
| EB Garamond | Work Sans | scholarly, museums | S/SS | thin text on dark screens |
| EB Garamond | Manrope | heritage product | S/SS | signage |
| Cormorant Garamond | Figtree | refined, weddings and perfume | S/SS | display face for body or small sizes |
| DM Serif Display | DM Sans | confident marketing | S/SS | bold variants of the display face (there are none) |
| Instrument Serif | Inter | modern tech editorial | S/SS | body text in the display face |
| Instrument Serif | Manrope | portfolio, studio | S/SS | dashboards |
| Literata | Figtree | long reading apps | S/SS | posters |
| Crimson Pro | Public Sans | academic, policy | S/SS | kids' products |
| Bitter | Source Sans 3 | sturdy, how-to guides | S/SS | luxury |

### Sans, display and mono

| Display | Body | Mood and use | Fallback | Do not use for |
|---|---|---|---|---|
| Inter | Inter | neutral product UI | SS/SS | brands that need a distinct voice |
| IBM Plex Sans | IBM Plex Sans | enterprise, finance tools | SS/SS | soft lifestyle brands |
| IBM Plex Sans | Source Serif 4 | finance site, research | SS/S | children |
| Public Sans | Public Sans | government, forms | SS/SS | expressive campaigns |
| Manrope | Inter | SaaS landing | SS/SS | print at long lengths |
| Space Grotesk | Inter | developer tools, crypto | SS/SS | long body in the display face |
| Space Grotesk | IBM Plex Sans | data and engineering | SS/SS | formal legal |
| Outfit | Karla | startup, geometric | SS/SS | italic emphasis in headings |
| DM Sans | DM Sans | clean commerce | SS/SS | small dense data tables |
| Atkinson Hyperlegible Next | Atkinson Hyperlegible Next | accessibility first, low vision | SS/SS | brands needing elegance |
| Archivo | Archivo | one family, wide headlines | SS/SS | long text at narrow widths |
| Archivo | Newsreader | annual report | SS/S | tiny captions in condensed widths |
| Bebas Neue | Karla | event poster, sport | D/SS | lowercase or running text |
| Anton | Work Sans | bold campaign, street | D/SS | body text or more than 6 words per line |
| Oswald | Source Sans 3 | news poster, fitness | D/SS | paragraphs |
| Big Shoulders | Public Sans | wayfinding, city posters | D/SS | quiet luxury |
| Unbounded | Figtree | futurist, music | D/SS | long headlines (very wide) |
| Syne | Inter | art and culture | D/SS | finance |
| Nunito | Nunito Sans | friendly app | SS/SS | serious legal |
| Fredoka | Nunito | children, games | D/SS | adult services |
| Baloo 2 | Hind | friendly Hindi and Latin | D/SS | formal documents |
| Space Mono | Work Sans | retro-technical poster | M/SS | long code in the display face |
| JetBrains Mono | Inter | code docs | M/SS | prose set in mono |
| Source Code Pro | Source Sans 3 | tutorials with code | M/SS | posters |
| Fira Code | IBM Plex Sans | terminals, tools | M/SS | text where ligatures may confuse learners |

## Fallback stacks

| Code | CSS font-family tail |
|---|---|
| S | `Georgia, "Times New Roman", serif` |
| SS | `system-ui, "Segoe UI", Roboto, sans-serif` |
| D | `"Arial Narrow", Impact, sans-serif` |
| M | `ui-monospace, Menlo, Consolas, monospace` |

D is only a rough stand-in; check that the headline still fits when it loads.

## Families

Scripts beyond Latin: cy Cyrillic, gr Greek, vi Vietnamese, hb Hebrew, deva Devanagari.

| Family | Variable axes | Italic | Also covers |
|---|---|---|---|
| Fraunces | SOFT, WONK, opsz 9-144, wght 100-900 | y | vi |
| Source Serif 4 | opsz 8-60, wght 200-900 | y | cy gr vi |
| Newsreader | opsz 6-72, wght 200-800 | y | vi |
| Libre Baskerville | wght 400-700 | y | - |
| Lora | wght 400-700 | y | cy vi |
| Playfair Display | wght 400-900 | y | cy vi |
| EB Garamond | wght 400-800 | y | cy gr vi |
| Cormorant Garamond | wght 300-700 | y | cy vi |
| DM Serif Display | static 400 | y | - |
| Instrument Serif | static 400 | y | - |
| Literata | opsz 7-72, wght 200-900 | y | cy gr vi |
| Crimson Pro | wght 200-900 | y | vi |
| Bitter | wght 100-900 | y | cy vi |

### Sans, display and mono families

| Family | Variable axes | Italic | Also covers |
|---|---|---|---|
| Inter | opsz 14-32, wght 100-900 | y | cy gr vi |
| Source Sans 3 | wght 200-900 | y | cy gr vi |
| IBM Plex Sans | wdth 75-100, wght 100-700 | y | cy gr vi |
| Work Sans | wght 100-900 | y | vi |
| DM Sans | opsz 9-40, wght 100-1000 | y | - |
| Manrope | wght 200-800 | n | cy gr vi |
| Figtree | wght 300-900 | y | - |
| Karla | wght 200-800 | y | - |
| Space Grotesk | wght 300-700 | n | vi |
| Outfit | wght 100-900 | n | - |
| Atkinson Hyperlegible Next | wght 200-800 | y | - |
| Public Sans | wght 100-900 | y | vi |
| Archivo | wdth 62-125, wght 100-900 | y | vi |
| Bebas Neue | static 400, capitals | n | - |
| Anton | static 400 | n | vi |
| Unbounded | wght 200-900 | n | cy vi |
| Syne | wght 400-800 | n | gr |
| Big Shoulders | opsz 10-72, wght 100-900 | n | vi |
| Oswald | wght 200-700 | n | cy vi |
| Nunito | wght 200-1000 | y | cy vi |
| Fredoka | wdth 75-125, wght 300-700 | n | hb |
| Baloo 2 | wght 400-800 | n | deva vi |
| JetBrains Mono | wght 100-800 | y | cy gr vi |
| IBM Plex Mono | static 100-700 | y | cy vi |
| Space Mono | static 400 and 700 | y | vi |
| Source Code Pro | wght 200-900 | y | cy gr vi |
| Fira Code | wght 300-700 | n | cy gr |
| Nunito Sans | YTLC, opsz 6-12, wdth 75-125, wght 200-1000 | y | cy vi |
| Hind | static 300-700 | n | deva |

## Non-Latin partners

A Latin family without your script falls back to whatever the device has, so one line mixes two faces. Name the partner in the stack, after the Latin family.

| Script | Sans | Serif |
|---|---|---|
| Devanagari | Noto Sans Devanagari, Hind, Mukta | Noto Serif Devanagari |
| Arabic | Noto Sans Arabic | Noto Naskh Arabic |
| Japanese | Noto Sans JP | Noto Serif JP |
| Simplified Chinese | Noto Sans SC | check the publisher |
| Korean | Noto Sans KR | check the publisher |
| Thai | Noto Sans Thai | check the publisher |
| Hebrew | Noto Sans Hebrew | check the publisher |

## Look up and install

1. Find the publisher's release of the family.
2. Read the licence file in it.
3. List the axes and their default values.
4. Confirm the scripts, subsets and file formats you need.
5. Install by name when needed, and keep the licence file beside any font you ship.

## Traps

- Calling a font free because it downloads free. Read the licence.
- A variable file whose default is an extreme weight or width: set `font-weight` and `font-stretch` yourself.
- A display face used for body text.
- A single-weight family with bold applied: the browser fakes it and it smears.
