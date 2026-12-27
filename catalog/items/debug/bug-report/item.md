---
name: bug-report
description: "Use when a bug or crash needs writing up, or a chat message, log or screenshot must become a report someone else can reproduce. Gives the fields to fill and the report skeleton."
---
# Bug report

Fill the fields from what was seen. Where you do not know, write "unknown" and do not guess. It installs as a new file at `docs/templates/bug-report.md` and never replaces an existing one.

Before you hand it over, check three things:

- A reader with no access to your chat can follow the steps from a clean start.
- Every statement of fact carries or falls under an evidence label.
- Keys, tokens, addresses and personal data are removed from logs and pictures, and the report says so.

## Fill in

- {surface}: where the fault shows, such as a screen, command, endpoint or job
- {machine}: operating system and device or host type, without its name or address
- {branch or build}: the branch, commit or release that was running
- {versions}: versions of the runtime, client app or tools involved, read from the tool, not from memory
- {data state}: the records, account role or settings needed for the fault to show
- {steps}: numbered actions from a clean start, one action each, with the exact input
- {expected}: what should have happened, and where that expectation comes from
- {actual}: what happened instead, in a sentence
- {raw paste or screenshot}: the output as seen, copied and not retyped, with secrets removed; wrap text output in a code block so the tracker does not reformat it, and attach pictures as files
- {evidence label}: how you know, from the four below
- {severity}: how much it hurts, on the project's scale
- {first seen}: date, build or event when it was first noticed, and how often it happens
- {what changed since it last worked}: releases, config, dependencies or data since then, or "never seen working"
- {already tried}: each attempt and what it showed
- {repro test}: the name and place of a test that fails because of this, or "none yet"
- {owner of the fault}: only when filing: this project, a dependency or the environment
- {duplicate search result}: only when filing: the words searched and what matched
- {model and host}: only when filing text a model wrote: the model and the app
- {issue tracker}: only when filing: where that project keeps bugs

Evidence labels:

| Label | Means |
|---|---|
| agent-run | An agent ran the steps and saw the result |
| user-confirmed | A person saw it and said so |
| inferred | Worked out from logs or code, not observed |
| blocked | Could not be checked, with the reason |

If the project has no severity scale, use: blocks work, has a workaround, cosmetic. The project's own scale wins.

## Skeleton

```markdown
# {surface}: {actual}
## Environment
Surface: {surface} | Machine: {machine}
Branch or build: {branch or build}
Versions: {versions}
Data state: {data state}
## Steps to reproduce
{steps}
## Expected
{expected}
## Actual
{actual}
{raw paste or screenshot}
## Evidence label
{evidence label}
## Severity
{severity}
## First seen
{first seen}
## What changed since it last worked
{what changed since it last worked}
## What was already tried
{already tried}
## Repro test
{repro test}
```

Put a theory about the cause in its own line marked "Guess:", after Actual. Never mix it into what was observed.

### Extra block for someone else's project

Do these in order before anything is posted to the project's {issue tracker}.

1. Decide whose fault it is: {owner of the fault}. Reproduce without your own code if you can. If the fault is not in the project you meant to file on, say so, stop, and file with whoever owns it.
2. Search open and closed reports with the tracker's search: {duplicate search result}. A closed report that still reproduces on a current version points to a regression: say which version you ran. Comment on an existing report only to add something new, such as another way to trigger it or a narrower trigger.
3. If a model wrote or drafted the text, add this line to the body: "Written by an AI model: {model and host}." Put "model and host not known" when you cannot tell them. Leave the line out when a person wrote it.
4. Show the person the exact title and body. Post only after a clear yes to that text; if the text changes, ask again.
5. Post only with a tool that is already signed in. Do not install one or sign in for them. Otherwise give them the text to post.
6. Send bugs to the tracker, and ideas or support questions to the project's discussion or help channel.

A security hole does not go in a public report. Use the project's private reporting route.
