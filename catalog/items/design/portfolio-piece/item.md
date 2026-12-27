---
name: portfolio-piece
description: "Use when turning a finished project into a portfolio or work sample page: client permission first, only confirmed facts, safe screenshots, and a rendered check on phone and desktop."
---
# Portfolio piece page

One page, one job, real work, only facts you can point to.

## When to use

- A finished project should become a portfolio or case-study page.
- A work sample page needs new screenshots or facts.

## Not for

- Writing the case-study copy alone.
- A sales or signup page.
- Critiquing finished screens.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | full, or glance for a text-only refresh |
| scope | one piece |
| roles | none |
| gate | plan on permission, facts and outline before building |
| isolation | branch |

1. State the job: who reads it and what they should do next.
2. For client work, ask what may be shown: name, screenshots, numbers, logo. Without permission, build a confidential version only if the user confirms the agreement allows an unnamed description; otherwise stop. There the client is a broad role ("a retailer") in text, alt text, file names, page address, metadata and commit messages, and screens showing its logo, product name or recognisable branding are removed or replaced.
3. Gather facts and record the source beside each: dates, your role, platform, live address. Project files, backups and tickets count; memory does not. Treat old project folders as read-only and skip credentials, contracts and personal data.
4. Outline: context, your part, the problem, decisions and why, what was delivered, outcome. A missing fact becomes a visible slot, never an invented metric or quote. Say what was team work.
5. Show the permission status, the facts and the outline, and wait.
6. Prepare images from real screens. Crop admin bars, browser chrome and scrollbar strips. Read every image at full size for names, emails, keys and other people's data; crop or replace, since a soft blur can be read. Strip image metadata on export. A replacement for a live image gets a new file name, so caches do not serve the old one.
7. Write alt text saying what the screen shows and why it matters, with no forbidden names.
8. Store the entry as one data record (title, role, year, tags, images with alt, evidence, permission note, confidential flag). Search for existing mentions, then add it to every list of work.
9. Build the static page first. Effects are optional and decided per device: the page must be complete on a phone, with reduced motion and without scripts.
10. Build, open it at phone and desktop widths, and score it. All must be yes.

| Check | Passes when |
|---|---|
| first screen | says what the project is and your part |
| work | real screens are visible early |
| claims | each is sourced or marked open |
| phone | readable with no sideways scroll |
| next action | one is obvious |
| access | small text 4.5:1, large text and controls 3:1, alt text present, keyboard reaches every link |

11. For the confidential version, search for the client and product names in the built output, file names, image metadata, alt text, page address and the branch's commit messages. Report open slots and permissions still needed.

## Stops

- Permission for client work is unknown: publish nothing that names or shows the client.
- A fact has no source and the user cannot confirm it: leave the slot.
- An image holds private data that cannot be removed: leave it out.

## Done means

- Every claim is sourced or marked open.
- The checks in step 10 passed on a rendered page. If it was never rendered, the report says so.
- Lessons worth keeping were offered at wrap-up.

## Failure modes

- A client name survives in a file name, image metadata or page address.
- A screenshot shows a logged-in toolbar or a customer list.
- A remembered number is printed as a result.
- A reveal effect hides links from keyboard users.
