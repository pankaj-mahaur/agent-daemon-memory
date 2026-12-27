---
name: case-study-brief
description: "Use when you want a case study, customer story or project write-up for a portfolio or sales, from notes. Checks each number and quote for source and permission, and can keep the client unnamed."
argument-hint: "[project notes and client name or confidential]"
---
# Case study brief

One story on one page, outcome first, where each number and quote can be defended.

## When to use

- Project notes have to become a customer story or portfolio entry.
- The story must not identify the client.

## Not for

- Adding the finished page to a site index or content collection.
- A long article or tutorial. Use <<item:article-pipeline>>.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | full |
| scope | brief |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Intake. Client name or "confidential"; sector; the brief; 2 to 4 deliverables with 2 to 4 tags each; live address or "decommissioned"; a screenshot and what it shows; capability tags; where it will be published and who approves it. Ask for what is missing.
2. Claims. Every sentence is a claim about a real client. An unknown is a question or a bracketed gap, as in <<item:no-invented-facts>>.
3. Write situation, constraint, decision, result and quote. Lead with the outcome and tell one story. Name the problem each feature solved. A quote is only words the client actually said; with none, write a quote request instead.
4. Numbers. Each needs a source, with its baseline and period, and permission to publish. Missing either, leave it out or mark it pending.
5. Confidential mode. Use the role in every place: body, description, alt text, image file name, address slug, commit message and file metadata. Leave out the live address and any link to the client, and attribute the quote by role. Before handing over, search all of them for the client name, domain, short forms, product names and people's names. Use a screenshot only once it is confirmed anonymised, with logged-in bars cropped. Then ask whether sector plus numbers still point to one company.
6. Listing and tags. Write the card its own one or two sentences, not a copy of the page's top line. Leave counts out of the deliverables heading, since they go stale. Tag by sector and problem.
7. Hand over three things: the page, the quote request and an approval checklist (numbers, quote, name and logo, screenshot), each marked given or pending.

## Stops

- A number with no source or permission does not appear as fact.
- The client name turns up anywhere in confidential mode: fix it before handing over.
- Publishing and sending the quote request are the user's actions.

## Done means

Answer each yes or no.

- Every number and quote has a source and a permission state.
- In confidential mode, there is no link to the client, and a search for the client name, domain, short forms, product names and people's names found nothing.
- The page, quote request and checklist were all delivered.
- Corrections worth keeping were offered at wrap-up.

## Failure modes

- A plausible result figure fills the empty result part.
- The name is gone from the text but stays in the image file name or slug.
- A paraphrase ends up inside quotation marks.
