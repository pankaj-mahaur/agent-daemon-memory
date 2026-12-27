---
name: release-notes-video
description: "Use when users should watch what's new rather than read about it: a release becomes a short captioned clip showing three to five improvements you shipped, scripted, proven and checked."
argument-hint: "[version or change list]"
---
# Release notes video

The costly mistake is reading the merge list aloud. Pull request titles describe work; viewers care about what they can now do.

## When to use

- A version is shipping or has shipped and needs a short video for users.
- A change list or release notes exist and someone wants to show them, not only publish text.

## Not for

- Writing the release notes themselves; that is <<item:write-release-notes>>.
- A product launch film or a tutorial on one feature.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | small |
| scope | project |
| roles | none |
| gate | plan, review, per-action |
| isolation | none |

Settle first: the release, the audience, where it will be posted (this sets the shape of the frame), the length and whether a voice is used. A starting point is 60 to 90 seconds.

1. Get the change list: the release notes, or the merged pull requests since the last tag. GitHub can generate that list when you draft a release; treat it as raw input.
2. Pick 3 to 5 changes a user can see or feel. Drop refactors and internal work. A breaking change is always in, with what the viewer has to do.
3. Check each pick is in the released build, or the exact release candidate if the video is made before release, not only merged. A change behind a flag is left out or labelled.
4. Script one beat per change: what you can now do, then the proof. Open with the biggest one, with no logo intro. For a full sourcing pass on the lines, use <<item:proof-script>>. Get the list and script approved.
5. Record or animate each proof from that same build: <<item:demo-recording>> captures a web app flow, and <<item:explainer-animation>> covers a change that cannot be filmed. Use demo data, with notifications off and no keys, email addresses or customer names on screen. Label an animation that stands in for the real screen.
6. Add the voice if any, then captions timed from the final audio with <<item:caption-pass>>. Without a voice, the on-screen text has to carry each beat alone.
7. Render a review copy and check it for black frames, clipped text and audio faults. Watch it once with sound, and once with sound off at phone size.
8. Before publishing, compare each beat with what finally shipped; re-record or cut any that changed.
9. Pack the release: video, captions file, cover frame, title, short description and a link to the full notes. Publishing is the user's step unless they ask you to do it.

## Stops

- The pick list and script need a yes before recording.
- Any paid voice, music or generation call needs the estimate shown and a yes.
- A change you cannot show working is cut or raised with the user.
- A yes to the cut is not a yes to publish.

## Done means

- Each beat matches the build it was recorded from, and what finally shipped once it is out.
- The review copy was watched and its findings fixed.
- The pack holds only final files, and what could not be checked is listed.
- Offer the lessons of this run at wrap-up.

## Failure modes

- A feature recorded on a development build that differs from what shipped.
- Six or more changes squeezed in, so none is remembered.
- A version number or date spoken in the audio that then slips, forcing a new recording. Keep it on a title card that can be re-rendered.
