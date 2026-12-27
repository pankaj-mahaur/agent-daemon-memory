---
name: compliance-templates
description: "Use when you need a blank audit sheet: control matrix, evidence index, processing record, risk register, impact assessment, corrective action, management review or incident log."
---
# Compliance sheets

Take only the sheet you need. Fill it from real systems, date it, name an owner, and link each line to its record: a filled sheet with no record behind it proves nothing. Required fields differ by law and standard, so check the current text. This is not legal advice.

## Fill in

- {organisation}: legal name of the entity
- {frameworks}: the ones this sheet serves
- {owner}: the person accountable
- {cadence}: how often it is redone
- {retention period}: the longest that any applicable rule asks; check each
- {rating scale}: how likelihood and impact are scored
- {date}: the day it was filled, never backdated

## Skeleton

Every sheet starts with this header.

```text
{organisation} | {frameworks} | owner {owner} | updated {date} | redo {cadence} | keep {retention period}
```

Control matrix

```text
control id | requirement pointer | framework | what it does | owner | how often
evidence location | last operated | status | independent auditor
```

Evidence reuse index

```text
artefact | owner | refresh cadence | last dated | effort to get: low, medium, high
controls served (framework: pointer, confidence)
  high = same record satisfies, medium = needs an overlay, low = concept only
reuse score = number of control links
```

Record of processing

```text
activity | we are: controller or processor | joint controller | purposes
people | data categories | lawful basis, one per purpose
recipients | transfers and safeguard | retention | security measures
```

Risk register

```text
id | cause -> event -> effect | asset or system
likelihood, impact, rating ({rating scale}) | treatment | linked controls
owner | due | residual rating | accepted by and date | last reviewed
```

Data protection impact assessment (for high-risk processing)

```text
activity | what is processed and how | why necessary and proportionate
risks to people | measures | residual risk | data protection officer's advice
authority consultation needed: yes or no | review date
```

Corrective and preventive action

```text
id | source | problem | containment | correction
root cause and method | corrective action | preventive action | owner | due
effectiveness criterion (set before closing) | evidence and result
approved by | closed on
```

Management review

```text
period | attendees
inputs: audit results, feedback and complaints, performance, nonconformities
  and actions, risks, changes affecting the system, earlier actions,
  improvement ideas, new requirements
decisions | resources | actions with owner and date
check the framework's own list of required inputs
```

Incident and breach log (log every breach, notified or not)

```text
id | occurred | found | what happened | data or systems | people affected
severity | personal data breach: yes or no | notify authority: decision and why
sent at | individuals told | root cause | action id | post-incident review date
```

One artefact can serve several frameworks: cite it twice instead of copying it.
