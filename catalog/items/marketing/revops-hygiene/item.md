---
name: revops-hygiene
description: "Use when leads get lost between marketing and sales, old deals clutter the pipeline, the forecast cannot be trusted or the CRM is full of duplicates. Counts problems, changes nothing."
argument-hint: "[export or system] [pain]"
---
# Revenue operations hygiene

Find where leads leak and records rot. Nothing live is touched; a person runs the fixes.

## When to use

- Leads go cold, unowned or ping-pong between teams.
- Reports disagree.
- Stage rules are ignored, or scoring or routing is distrusted.
- Duplicates and stale records pile up.

## Not for

- Writing or agreeing lead stage rules: <<item:lifecycle-definitions>>.
- Sales documents, outreach or email sequences.
- Designing tracking events.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | one sequence |
| scope | revenue records |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Read project notes, then ask what is missing: sales-led or product-led, deal size and cycle, which system holds the truth, what syncs into it, lead volume, team size and hours, the pain.
2. Work read-only: exports, screenshots, settings pages or read-only queries. No edit, merge, delete or automation switch. Report personal data as counts and record ids; no names or emails in the report or memory.
3. Map where lead and account data lives, which system wins per field and where sync disagrees.
4. Check records against the written stage rules: count records with no owner, past a time limit or in a stage with no way out. Missing or disputed rules are a finding; writing and agreeing them is <<item:lifecycle-definitions>>.
5. Handoff: from timestamps, count qualified leads never accepted or rejected, late first contacts, rejections with no reason code and rejected leads with no next step.
6. Scoring: fit points and engagement points (pricing and demo actions far above reading), negatives (rival, student, unsubscribe, hard bounce), decay for old activity. Set the threshold by scoring past won and lost deals and seeing where they split.
7. Routing: most specific rule first (existing owner, named account, segment, territory), then round robin that skips absent or full people, always a fallback queue and a decision log. Walk sample leads through, including blank fields.
8. Speed: median time to first contact and share within target, from timestamps, by hour of day.
9. Deals: each stage needs required fields and an exit based on what the buyer did. Flag stage skips, stays over about twice the average, close dates pushed twice, no next step, no loss reason.
10. Data: count duplicates (people match on email, with name plus company only a possible match to check by hand; accounts match on domain, then company name; a shared domain alone never makes two people one record), missing required fields, ownerless records, untouched 12 months, bounced contacts. Propose which record and field wins a merge; sample by hand and back up before any bulk run.
11. List automations on paper first: trigger, action, exclusions (customers, rivals), loop risk, off switch.
12. Report metrics with formula, source and owner: stage conversion, time in stage, velocity (open deals times average size times win rate, divided by cycle length).
13. Fix plan ordered by leak size and risk: what, where, who runs it, how to check, how to undo.

## Stops

- The plan gate: sources and scope go to the user before records are read.
- Any write to a live system: print the step for a person.
- No access: work from a described process and mark findings unverified.

## Done means

- Each finding has a count and where it was seen.
- Every stage has entry, exit, owner and time limit, or is flagged.
- Each fix has a check and an undo.
- Offer any lesson about this funnel at wrap-up, without personal data.

## Failure modes

- Automating a broken process makes it fail faster.
- Content downloads read as buying intent.
- A bulk merge with no backup cannot be taken apart.
- Outside benchmarks quoted as targets; use your own history.
