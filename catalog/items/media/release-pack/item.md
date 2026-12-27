---
name: release-pack
description: "Use when a finished video needs title, description, chapters, tags, cover and schedule prepared for upload. Writes and prints the pack; publishes only on your explicit word."
---
# Video release pack

Prepare the publishing pack for a finished video and print it. You post or schedule nothing on your own.

## When to use

- A final cut exists and the user wants it ready to upload.
- Title, description, chapters and the rest are wanted in one pass.

## Not for

- Writing the script.
- Making the cover art.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | light |
| scope | the episode folder |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Find the final file, its transcript or script, and the episode folder. Look for an earlier pack there and update it instead of adding a second one. Say which platforms you will cover and which files you will write.
2. For each platform, take aspect and length from a dated specification table such as <<item:platform-specs>>. Read the title, description, tag, chapter and AI label rules from the platform's own help pages and note the date. Do not quote limits from memory. Mark anything you could not check as unverified.
3. Draft three titles per platform. Each must be true of what the video shows.
4. Write the description from what is actually said. Give a source for every factual claim, or cut the claim.
5. Write the caption and hashtags.
6. Take chapter times from the final file, not from the script plan. Cuts move everything after them. Open two or three of the times in the file and confirm the topic starts there.
7. Add tags, a proposed date and time with its time zone, and the cover (an existing image or a named frame with its timestamp).
8. If a picture, voice or person is synthetic, add a disclosure line and name the label setting to switch on.
9. Give each platform its own section: titles, description, caption and hashtags, chapters, tags, schedule, cover, disclosure and unverified limits. Save the files in the episode folder, print the pack in the reply and ask the user to upload it.

### When the user asks you to publish

Do it only on an explicit word for this particular video. A yes for an earlier one does not carry over.

- Connecting an account needs a person to authorise it in the browser. Give the link and wait.
- A post exists only when post identifiers come back. A job or upload identifier is not a post identifier. An empty list of posts is a failure, even when the call reports success.
- Social interfaces share a small request budget. Connect once and publish on demand. If publishing is asynchronous, check status at the interval the documentation gives until a post identifier or an error appears. Otherwise do not poll.
- After a failed or unclear call, look at the account before sending again, or you may post twice.

## Stops

- No final file, or it is still being edited: say so and do not invent chapter times.
- A claim has no source: drop it or ask.
- Publishing was not asked for: stop after the printed pack.
- Authorisation or identifiers are missing: report the post as not made.

## Done means

- One pack per platform is printed and saved in the episode folder.
- Chapters match the final file.
- Nothing was sent, or each sent post has its identifiers listed.
- A lesson worth keeping was offered at wrap-up.

## Failure modes

- Chapters copied from the plan point to the wrong moments.
- A title promises something the video never shows, and viewers leave in the first seconds.
- A success message with no identifiers is reported as posted.
