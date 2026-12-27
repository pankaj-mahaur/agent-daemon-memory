---
name: question-bank
description: "Use for a ready list of questions by project type, such as web app, API, mobile, library, data, docs or research, to ask at kickoff or before setting up an agent. Each has a default."
---
# Discovery question bank

Pick a few rows, not the whole file. The defaults are starting suggestions; the project's own files override them.

## How to use it

- Read the project first. Drop every question that a file, a saved fact or an earlier answer settles.
- Take General plus the one or two groups that match. Ask only what would change what you do next.
- Ask one at a time, the answer others depend on first, with its default, answerable by a short token such as yes or a letter.
- "Go with the default" takes the default. Stop when the open decisions are settled, not at a count.
- Keep secrets, passwords and keys out of both questions and answers. A permission given in one session does not carry into the next.

"Feeds" names what the answer turns into: a rule, checklist, add-on, skill, doc or none.

## General

| Question | Default | Why it matters | Feeds |
|---|---|---|---|
| What kind of work is this and who uses it? | Infer from the repository | Sets which later groups apply | doc |
| What hurts most today? | Start with that | Points the first effort at real pain | checklist |
| Which mistake would cost the most? | Guard that first | Decides what needs a hard check | rule |
| What does done mean here? | Tests pass and the change was run | Stops early victory claims | rule |
| Where do docs live and who keeps them? | Short notes beside the code | Avoids a second, stale home | doc |
| Which tools and commands are mandatory? | The ones in the project files | Prevents a parallel toolchain | rule |
| Which style rules go beyond the formatter? | Follow neighbouring code | Cuts review rework | rule |
| What is the goal of this period? | Ship the current item | Filters side quests | doc |
| What needs a question before acting? | Deleting, publishing, spending, deploying | Sets the risk line | rule |
| Once a task is released, how far should work run? | To the finish, within scope | Avoids needless check-ins | rule |
| What reply style do you want? | Short, answer first | Saves reading time | rule |
| Which language for written artifacts? | English | Keeps files readable by all | rule |

## Web app

| Question | Default | Why it matters | Feeds |
|---|---|---|---|
| Which browsers and screen sizes? | Current evergreen, phone first | Bounds layout and test work | checklist |
| Which accessibility level? | WCAG 2.2 AA | Costly to add late | checklist |
| How do people sign in? | The existing provider | Changes sessions and data rules | doc |
| Where is it deployed and previewed? | Current host, preview per change | Defines how work is seen | doc |
| What is the performance budget? | Core Web Vitals in the good range | Gives a number to fail on | checklist |
| What is the visual source of truth? | Existing components and tokens | Stops invented styling | rule |

## API

| Question | Default | Why it matters | Feeds |
|---|---|---|---|
| Who calls it? | Internal callers only | Decides how careful changes must be | doc |
| How is it versioned? | Additive changes only | Protects existing callers | rule |
| What does an error look like? | One consistent shape | Callers can handle failures | rule |
| How are callers authenticated and authorised? | Deny by default | A missed check exposes data | rule |
| Are there limits and pagination? | Paginate lists and cap sizes | Prevents overload | checklist |
| Where is the contract written? | Generated from code | Keeps it from drifting | doc |

## Mobile app

| Question | Default | Why it matters | Feeds |
|---|---|---|---|
| Which platforms? | Both major ones | Doubles testing | doc |
| Which minimum OS versions? | What current users run | Limits usable features | rule |
| What works offline? | Read cached data, queue writes | Shapes storage early | checklist |
| How do builds reach users? | Beta track first | Store review adds delay | checklist |
| Which permissions and personal data? | Ask at the point of use | Affects review and trust | rule |

## Library

| Question | Default | Why it matters | Feeds |
|---|---|---|---|
| What is the public surface? | As small as possible | Everything exposed must be kept | rule |
| Which runtimes are supported? | Currently maintained ones | Sets the test matrix | checklist |
| What compatibility do you promise? | Semantic versioning | Decides what counts as breaking | rule |
| May new dependencies be added? | Avoid them | Users inherit each one | rule |
| How is a release published? | A person triggers it | A bad release cannot be quietly undone | checklist |

## Data and ML

| Question | Default | Why it matters | Feeds |
|---|---|---|---|
| Where is the data from and how sensitive is it? | Treat it as personal | Sets handling and sharing | rule |
| How are results judged? | A fixed held-out set and a baseline | Makes improvement provable | checklist |
| How is a run reproduced? | Pinned versions, seeds, recorded runs | Results can be checked later | checklist |
| What compute or spend limit applies? | Ask before billed runs | Cost grows unnoticed | rule |
| Where do outputs and models live? | Outside version control | Keeps the repository usable | rule |

## Docs site

| Question | Default | Why it matters | Feeds |
|---|---|---|---|
| Who is the main reader? | A first-time user | Sets depth and order | doc |
| What is the source of truth? | Text next to the code | Changes travel together | rule |
| How is freshness checked? | Link and example checks | Broken examples lose readers | checklist |
| Which versions are shown? | Latest only | Each extra version is upkeep | doc |

## Content

| Question | Default | Why it matters | Feeds |
|---|---|---|---|
| Who is the audience? | Infer from published pieces | Decides what to leave out | doc |
| Which voice, and which words to avoid? | Match published pieces | Keeps one recognisable tone | add-on |
| What format and length? | The channel's usual | Avoids rewrites | checklist |
| Who approves before publishing? | One named person | Publishing is hard to undo | rule |
| How are claims sourced? | Every fact has a source | Protects credibility | rule |
| Which images and quotes may be used? | Cleared material only | Rights problems are costly | rule |

## Research

| Question | Default | Why it matters | Feeds |
|---|---|---|---|
| Which decision will this serve? | None named yet: ask | Keeps the search bounded | none |
| How deep, and how long? | One pass, then check in | Stops open-ended digging | rule |
| Which sources are accepted? | Primary first | Sets evidence quality | rule |
| What should come out? | A short memo with links | Shapes the notes taken | doc |
| How is uncertainty shown? | A confidence label per claim | Separates fact from guess | rule |

## Operations

| Question | Default | Why it matters | Feeds |
|---|---|---|---|
| Which environments exist and which is live? | Assume live until shown otherwise | Prevents the wrong target | doc |
| Who may change live systems? | A person approves each change | Limits the damage of an error | rule |
| Are backup and restore tested? | Verify before changing anything | An untested backup may not restore | checklist |
| What is the rollback path? | Written before the change | No improvising during an outage | checklist |
| How is a failure noticed? | Logs and an alert on the main path | Silent faults last longest | checklist |
| Where do secrets live? | A secret store or ignored env file | Committed secrets must be rotated | rule |
