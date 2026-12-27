---
name: write-prd
description: "Use when what was discussed and agreed should be written down as a PRD or product spec, or a feature document is out of date. Writes what is already decided, with no second interview."
argument-hint: "[feature name] [size] [output path]"
---
# Write a requirements document

Put what the conversation and the code already say into a document someone can build from. Unknowns are listed, never invented.

## When to use

- A feature has been talked through and now needs writing down.
- An existing requirements document needs updating after new decisions.

## Not for

- Questioning the user to find out what they want.
- Splitting an approved document into issues or tasks.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | light |
| scope | project |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Gather the conversation, any list of settled decisions and the repository. Use the project's glossary words and respect its recorded architecture decisions.
2. Look for an existing document for this feature. If there is one, update it.
3. Outline which parts of the system will be added or changed, and what each is responsible for.
4. Show the outline and check it against the picture the user has, including where a test matters most. Do not reopen what is settled.
5. Write the draft under the headings of the project's requirements template, or else of <<item:prd>>, which also says what to add or trim for the size and kind of work. Where a story can be read two ways, number its checks (1.1, 1.2) so later tasks can cite them.
6. Default path: `docs/prd/<slug>.md`, with a version and a status line. It stays draft until the user approves it.
7. Trace: give each user story at least one acceptance check, or mark it as having none.
8. Show the path, the open points and the unchecked stories. After any edit, set it back to draft and ask for explicit approval again.
9. If it belongs in a tracker, print the command for the user to run.

## Stops

- There is not enough known to state the problem: say what is missing and write nothing.
- The outline does not match what the user expects: revise before drafting.
- Sources contradict each other: show both and ask.

## Done means

- The file exists, with status and version.
- Every story is traced or flagged, and every non-goal has a reason.
- Success measures are filled or listed as unknown.
- A lesson worth keeping was handed to wrap-up.

Check: read the decisions section as if the code had been reorganised. Anything that would now be wrong is rewritten as behaviour.

## Failure modes

- Features are listed before the problem is stated.
- A success measure has no baseline, so it can never be judged.
- Stories cover only the happy path.
- The user is asked again for what the conversation already says.
