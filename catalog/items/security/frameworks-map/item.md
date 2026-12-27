---
name: frameworks-map
description: "Use when unsure which compliance frameworks apply to a company, how far their evidence overlaps, or in what order to build and reuse it. Not legal advice."
---
# Frameworks map

Read when: you do not yet know which frameworks apply, are adding a second one, or want to reuse evidence. This is not legal advice: a qualified person confirms what applies.

13 named frameworks: seven have audit cards in <<item:framework-audit-cards>>, six are map rows only.

## Kinds

| Kind | Members | What it proves |
|---|---|---|
| binding law or regulation | GDPR, EU AI Act, US device quality rule | legal duty |
| certifiable management standard | ISO 27001, ISO 13485, ISO 42001 | a system was audited against the standard |
| assurance report | SOC 2 | an auditor's opinion over controls |

One kind never proves another.

## Which apply

| If the company | Look at | Usual driver |
|---|---|---|
| makes medical devices | ISO 13485, ISO 14971, and each market's rules (US device quality rule, EU device regulation) | law |
| handles personal data and is established in the EU, or offers goods or services to, or monitors, people in the EU | GDPR | law |
| provides or uses AI in the EU, or its output is used there | EU AI Act, perhaps ISO 42001 | law; standard by choice |
| offers AI elsewhere and buyers ask how it is governed | ISO 42001 | customers |
| sells business software to enterprises | SOC 2, ISO 27001 | customers |

## Map rows without a card

No card exists for these: read the official text.

| Framework | Look when |
|---|---|
| ISO 14971 | a device maker manages device risk |
| EU MDR | a medical device is sold in the EU |
| HIPAA | you handle US health data for a covered body or are one |
| PCI DSS | you store, process or send card data |
| NIS2 | you may be an essential or important entity in the EU |
| NIST CSF | a buyer or board wants a general security baseline |

## Overlap

High: the same record can satisfy both. Medium: same record plus a framework-specific addition. Low: shared idea, separate record. Verify every pair control by control; published percentages disagree.

| Pair | Overlap | Still needed |
|---|---|---|
| ISO 27001 and SOC 2 | high | each one's scope, report form and period |
| ISO 13485 and US device rule | high (the rule incorporates the standard from 2 February 2026) | complaints, adverse event reports, labeling, identifiers, recalls |
| ISO 42001 and ISO 27001 | medium to high (management clauses, suppliers, data) | AI impact assessment, lifecycle, use of AI |
| ISO 42001 and AI Act quality system (Art. 17) | medium | the legal duties themselves |
| GDPR and ISO 27001 | medium (security, access, incidents) | processing record, lawful basis, rights |
| AI Act and GDPR | low to medium | separate assessments |
| ISO 13485 and ISO 27001 | low (document control, corrective action) | the rest |
| ISO 14971 and ISO 13485 | risk process plugs into the quality system | risk files |

Widely shared families: document control, risk management, suppliers, incident response, training, internal audit, corrective action.

## Reuse order

1. Start from the framework you already run well.
2. Add the one with the highest overlap.
3. Build each artefact to the strictest requirement and add overlays for the rest.
4. Keep one evidence pool and trace every artefact to the controls it serves.
5. Build first: risk register, asset list, incident log, supplier reviews, policy set.

Sheets for these are in <<item:compliance-templates>>.

## Calendar (heuristic)

- Spread internal audits over the year, each before its external visit.
- Hold one management review that covers every system's required inputs.
- Track auditor independence across all frameworks.
- Tell the other frameworks' owners about each finding: stale evidence breaks reuse everywhere at once.
