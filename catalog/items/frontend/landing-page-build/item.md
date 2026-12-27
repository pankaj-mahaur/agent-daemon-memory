---
name: landing-page-build
description: "Use when building a landing, launch, signup or event page, or one page that sells a product, app or tool and turns its visitors into signups or email leads. Words are settled before the build."
argument-hint: "[product or offer] [style set] [framework]"
---
# Landing page build

One page, one primary action. Words first, components second.

## When to use

- A landing, launch, campaign, signup or single-product page has to be built.
- A hero and its sections need copy that follows a framework.

## Not for

- Only writing or redoing the words of a page: <<item:copy-first-pass>>.
- A blog post, or a content program built to win search traffic.
- A multi-page application interface; build those screens as ordinary UI work.
- Setting up event tracking. Write a tracking plan after this.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | full, or glance for a copy and layout draft |
| scope | one page |
| roles | none |
| gate | plan on the copy before components |
| isolation | branch |

1. Read any design card, brand profile and existing copy the project has. Ask only for what is missing: product, one-line value, audience, main pain, main benefit, offer or price tiers, the one primary action, proof you really have (quotes, numbers, logos you may show), and a banned-claims list if the field is regulated.
2. Read the voice from the existing copy (formality, tone, person), then settle a style set and pick a framework. Project design tokens override any set.

| File | Read when: |
|---|---|
| references/style-sets.md | the project has no design tokens of its own |
| references/copy-frameworks.md | you pick a framework or write the hero |
| references/page-patterns.md | you choose sections, a page shape or a hero layout |
| references/stack-nextjs.md | the page is built with Next.js |

3. Write all the copy as plain text, section by section. Show it and wait for a yes before building components. Copy written into finished boxes gets cut to fit them.
4. Build mobile first. The primary action is visible without scrolling at 375 px wide and repeats lower down. Ask for as few fields as possible (email first), validate on blur, and say what to fix. Make tap targets about 44 by 44 px. Give every image explicit dimensions.
5. Set search and share tags: title of about 50 to 60 characters with the main term, meta description of about 150 to 160, one h1, canonical link, social card image at 1200 by 630 with its title and description tags, alt text, robots and sitemap entries, descriptive link text. Add structured data only for content visible on the page, and expect no FAQ rich result from it.
6. Measure speed with a lab tool. Targets: LCP 2.5 s or less, INP 200 ms or less, CLS 0.1 or less. Those limits are meant for the 75th percentile of real visits, so call your numbers lab results. A load-only lab run cannot measure INP. Do not lazy-load the hero image.
7. Check access basics: keyboard through every control, visible focus, contrast 4.5:1 for text and 3:1 for large text and controls, labelled fields, reduced motion respected. Test the accent button: white on orange often fails at small sizes.
8. Check claims. Every number, quote, logo, rating, badge and compliance mark traces to something the user supplied; otherwise remove it or leave a marked placeholder. No invented testimonials, live-activity counters, resetting countdowns or false scarcity. Search the copy for each banned-claims term (for example cure, guaranteed, risk-free) and fix or flag every hit. Legal sign-off belongs to a person. Disclose generated people or voices.
9. Report the files, each check and how you ran it, placeholders left and measures not run.

## Stops

- No primary action can be named: settle that before writing.
- A claim the page depends on has no source: ask, or ship a marked placeholder.
- The copy has not had a yes: do not build components.
- A regulated claim is in doubt: flag it for legal review and leave it out.

## Done means

- The built page matches the agreed copy and has one primary action.
- No placeholder or filler text is unreported.
- Speed, access and claims checks have a result or are listed as not run.
- Lessons worth keeping were offered at wrap-up.

## Failure modes

- Sample numbers from an example end up published as facts.
- Several equal buttons compete and visitors take none.
- Speed is declared good from reading the code.
- An A/B test changes several things at once, or stops when the result looks nice. Change one thing (headline or button first) and fix the sample size beforehand; low traffic cannot show small lifts.
