---
name: audit-prep
description: "Use when an audit or inspection for one framework is near: live records are tested against six card questions for a verdict and three actions. Not legal advice."
argument-hint: "[framework, scope, period]"
---
# Audit prep

Readiness check: **$ARGUMENTS**

One framework per run. The result is a readiness view, not the audit, not certification and not legal advice.

## When to use

- An internal audit, certification stage, surveillance visit, inspection or regulator enquiry is coming.
- You are partway through an assurance report's observation window.
- An incident, recall or observation, or a material change (scope, system, model, supplier class), has happened.
- A buyer or acquirer wants to know the compliance position.

## Not for

- Choosing which frameworks apply or sharing evidence between them: use <<item:frameworks-map>>.
- Writing the audit report, a certificate or a regulatory filing.
- A full rehearsal with interviews, graded findings and re-tested closure: use <<item:mock-audit>>.
- A code or infrastructure security review.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | one framework |
| scope | named entity, systems, products and period |
| roles | none |
| gate | plan for scope and samples; records are only read |
| isolation | none |

1. Get four things before any checking: the framework, the scope, the period, and the decision the result feeds (plan a programme, go to a certification stage, answer an observation, follow up an incident, classify a system).
2. Open the card for that framework in <<item:framework-audit-cards>>. The questions, hard rules and evidence names come from it.
3. Say that this is preparation, not legal advice, and that clause numbers must be checked against the current text.
4. Name who prepared or runs each control. That person does not judge it.
5. For each of the card's six questions, before looking at anything, write: the record you will request, the pass criteria, and the sample size (3 to 5 items by default).
6. Pull samples from the system of record (identity provider, tickets, repository, cloud logs, complaint system). The auditor or you choose the items, not the control owner. Do not accept a folder assembled for the audit.
7. Note each record's last update date and who made it. Spread samples over the whole period, including its first month. Take leavers, high-risk items and the highest-risk product first.
8. Judge each question:
   - pass: the record exists and meets the criteria written in step 5;
   - gap: it is missing or fails, or a procedure has no record of having run;
   - unverified: you could not reach it. Never count this as a pass.
9. Record each finding: control, clause or article from the card marked "check current text", sample identifiers, seen, expected, severity (critical, major, minor or observation, graded by impact), owner. Report identifiers and counts, not personal data.
10. Report pass, gap or unverified per question; which other frameworks the same gap touches; a verdict (ready only with no critical or major gap and nothing unverified; close critical gaps first when the critical and major gaps are few and can be fixed before the date; otherwise not ready); three actions with owner and date; and the open questions for a qualified adviser or the auditing body.
11. Hand lessons and accepted risks to wrap-up.

Adjust by audit type:

| Type | What matters most |
|---|---|
| Point in time | how fresh each record is |
| Period | every cycle inside the window; say which months the samples came from |
| Inspection response | each observation tracked to action and proof it worked; deadlines from the card |

If AI is in scope, include AI features inside bought software.

## Stops

- No decision, framework, scope or period: ask, do not start.
- No card for the framework: say so and stop. Do not invent requirements.
- Never backdate, rewrite or tidy evidence. Log the miss when you find it.
- Do not change a control during an observation window without a change record.

## Done means

- Six questions each show the record asked for, its date, the sample and a result.
- The verdict, three actions with owner and date, and the adviser questions are written.
- Nothing is described as certified or compliant.
- Lessons and accepted risks are offered at wrap-up.

## Failure modes

- Most questions end unverified: read access was not arranged. Ask for it per system before sampling starts.
- The verdict gets quoted for more than was checked: write the framework, scope and period on the same line as the verdict.
