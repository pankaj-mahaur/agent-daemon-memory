---
name: trust-critical-ui
description: "Use when a screen asks people for money, personal details, an ID or consent, or shows health results: design or review it for clear price, honest claims and no pressure."
---
# Screens that ask for money, identity or health data

Read when: you design or review checkout, pricing, paywall, subscription, ID upload, consent, personal onboarding questions, health results, or any screen showing scores, proof or claims about a person or product.

For each element ask: would a careful person trust the screen more or less, and what can they do with it? Remove what gives no trust and no action. This is design guidance, not legal or security review; which law applies needs a qualified person.

## Truth

- Every number has a real source you can name. No invented counts, ratings, testimonials or scarcity. Sample data says "sample".
- A badge, seal or "verified" mark says what was checked, by whom and when, and opens the explanation. If you cannot say that, remove it.
- Show only features that exist for this person. A planned or switched-off one says so or is left out.
- Health copy makes no diagnose, treat, cure or prevent wording and no proof claim unless a qualified reviewer signed it. Label it draft until then.
- When inputs disagree, show that they do.

## No pressure

- No countdowns, guilt wording, loss framing, zeroed streaks or pre-ticked extras.
- The free or decline path is visible next to the paid one.
- The full rules on tricks that push or trap people: <<item:dark-pattern-guard>>.

## Money

- Before the pay button: total price, currency, billing period, renewal date and how to cancel.
- The button names the action and amount ("Pay 12.00 per month").
- Block double submission. After a timeout, say the result is unknown and how to check. Never guess success or failure.

## Identity and data

- Ask only when needed; say why and what happens to the file.
- Consent to store is its own choice, not bundled with the terms. If refused, the product still works or says plainly what is missing.
- Do not force an account before it is needed. Offer export and delete where data is kept.
- State accepted formats and size before upload. Mask ID numbers after entry. Keep personal values out of URLs, logs and page titles.

## States

Design each one: no data, not enough history yet, partial, stale, pending review, failed, offline, permission denied, consent off. A missing value never shows as zero or as a verdict. An error keeps what was typed.

## Meaning and craft

- Colour never carries meaning alone: add an icon and words. Avoid alarm red, and grades or scores on a person where a plain word works.
- One primary action per view. Spacing, radius, type and shadow come from the scale, and accent roles are not mixed; a sloppy payment screen reads as unsafe.
- Contrast is computed on the real background (gradient, image, texture): 4.5:1 small text, 3:1 large.

## Submissions and login (WCAG 2.2)

- Legal, financial and data submissions can be reversed, checked for errors or confirmed first (3.3.4, AA).
- Information already given in the same process is filled in or selectable (3.3.7, A).
- Login needs no memory or puzzle test without an alternative; allow paste and password managers (3.3.8, AA).

## Before you sign off

- Search empty states, emails and notifications for claims, not only the main screen.
- Change the file name when a price or badge image changes, so no cached old one is served.
- A polished mock with placeholder statistics is the costliest leftover: search for every figure and trace it.

```print
https://www.w3.org/TR/WCAG22/
```
