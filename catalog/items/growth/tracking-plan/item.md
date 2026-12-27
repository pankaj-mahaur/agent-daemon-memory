---
name: tracking-plan
description: "Use when a site or product needs measurement: what to track, event names, properties, campaign tags and QA, or when analytics numbers have duplicates or gaps."
argument-hint: "[site or product]"
---
# Tracking plan

Every event answers a named question that changes a decision. The result is a plan file in the project, for any analytics tool. It does not install a vendor tag.

## When to use

- A launch or redesign needs measurement.
- Numbers are distrusted: duplicates, gaps, totals unlike the database.
- Someone asks what to track or how to name events and campaign links.

## Not for

- Finding where people drop off, or auditing channel attribution afterwards.
- Designing a test; here you only plan the events it needs.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | full |
| scope | project |
| roles | none |
| gate | plan |
| isolation | none |

1. Read what the project says about product, audience and goals. Find an existing plan or tracking code and extend it. Ask only what is missing: decisions the data feeds, key conversions, tools, stack, implementer, consent regions.
2. Write the questions first, each with the action you would take on the answer. An event that answers none is dropped.
3. Derive events backwards: page views, user actions, system facts (purchase, plan change), conversions and funnel steps. Split must-have from later. For a starting list of events and properties use the `event-library` reference, if installed; `references/plan-sheet.md` has the empty tables.
4. One naming rule: object then past-tense action, lower case with underscores, such as `account_created`. Variants are properties, not new names.
5. Per event record the question, exact trigger moment, typed properties with an example, client or server, owner and priority. Money and anything that must match the database fires from the server. One action sent by both carries a shared id.
6. Define shared properties once: page, user, campaign, object. Do not repeat what the tool collects. No email, name or free text (search terms can hold them) without a stated reason.
7. Mark conversions and the counting: once per session for leads and signups, every time for purchases.
8. Campaign tags: source (where), medium (channel type), campaign (initiative), content (variant), term (paid keyword). Lower case, one separator, one shared sheet of tagged links. Never tag internal links: it overwrites the real source.
9. Note consent: what may run before it, how consent state reaches each tool, retention and deletion. Have the current rule for each region checked; make no legal claim.
10. Show the plan and get it accepted before code changes. Then update the plan file found in step 1, or propose a path in the project's docs folder, fill its tables from the plan sheet and save it.
11. Write the QA list in the same file: fires once on the right trigger; properties filled and typed; works on phone and several browsers; no personal data; internal and test traffic excluded; one day of purchases or signups compared with the database. Print the steps for the tool's live or debug view, or the network panel, for the user to run.

## Stops

- No decision or question can be named: say tracking would collect noise, and ask.
- Personal data or consent is unclear: ask before planning that event.
- Changing an existing event name splits its history: ask first.

## Done means

- The plan file holds the event, conversion and campaign tables, each event tied to a question, plus the QA list.
- What was not tested in a live tool is stated.
- A naming or data trap worth keeping was offered at wrap-up.

## Failure modes

- Missing values: the property name differs from the registered one, the data layer is read before it exists, or processing delay is taken for loss.
- Duplicates: two tag containers, a double trigger, client and server with no shared id.
- Totals below the database: refused consent, blockers, client-only purchase events, different time zones.
- A reused commerce object in a data layer carries old items into the next event: clear it first.
