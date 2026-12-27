---
name: publish-gated
description: "Use when a draft or edit must go live through a CMS, admin panel or publishing connector. Reads fresh before each change, asks per step and checks the live page."
argument-hint: "[piece, change or draft file]"
---
# Gated publishing

Each step that changes something gets its own yes, is preceded by a fresh read and is followed by a look at the public page. A yes to a draft never publishes it.

## When to use

- Content is going live through a content system, admin panel or publishing connector.
- A published piece needs an edit, an image, an unpublish or a delete.

## Not for

- Editing content files that live in the repository: that is an ordinary file change.
- Only recording what a connector can do: fill in <<item:tool-contract>>.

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

1. Contract. Read the connector's live tool list and fill in <<item:tool-contract>>, or recheck a saved sheet. Use only exposed tools, never ones remembered from another system. A missing tool usually means a setting or capability is off: say so. Keys stay in the connector settings, never in the chat.
2. New piece. Gather the sources and show the full text; the wording rules are in <<item:no-invented-facts>>. After a yes, create it as a draft, report it as unpublished and give the admin link.
3. Existing piece. Read it just before you propose a change and again just before you apply it. Pass back the exact last-updated value or version from that read. If the system does not check it for you, compare it yourself before writing. On a stale-version conflict, read again, show what differs and ask again. Do not retry automatically.
4. Ask at the level of the action:

| Action | The yes it needs |
|---|---|
| Create a draft | to the shown text |
| Edit a draft | to the shown change |
| Edit a live piece | to the change and its stated public effect |
| Publish | its own, separate from the draft |
| Unpublish or delete | the current title, typed exactly |

Delete is not unpublish. When the wish is "take it offline", offer unpublish.

5. Images. Only a file the user named, from an allowed folder, with alt text, attached in its own approved update. If a lead image is required, add it before publishing.
6. Versions and caches. If the system keeps versions and reports a clash, read again instead of overwriting. If a cache sits in front of the public page, it may serve the old text for a while after publishing. Where the system offers a preview or shows a version number, use it to tell which text you are looking at.
7. Live check. Fetch the public page and compare it with the approved text. After an unpublish or delete, fetch the old address and check the lists to confirm the piece is gone; a cached copy may still show. A success reply from the tool does not prove the page changed. Report the real result, and claim no browser check that was not made.

Check errors against the connector's own list first. Usual meanings: 400 bad field; 401 not signed in; 403 not allowed or capability off; 404 wrong id or removed; 409 stale version or clash; 503 unavailable.

## Stops

- No yes for this exact action in this session: do not call it.
- A version conflict: no retry until the new text has been read and shown.
- A key or password appears in the chat: do not use it from there; point to the connector settings.
- A needed tool is not exposed: report it and stop that step.

## Done means

Answer each yes or no.

- Every change had its own yes and a fresh read.
- The public state was fetched and matches the action taken (new text shown, or piece gone), or the report says it was not checked or nothing went live.
- Draft or published state and the admin link were reported.
- Corrections worth keeping were offered at wrap-up.

## Failure modes

- "Looks good" on a draft is taken as "publish it".
- Someone else edits between your read and your write, and their change is lost.
- The cache still serves the old page and the piece is reported as live.
