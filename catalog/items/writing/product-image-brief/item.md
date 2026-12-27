---
name: product-image-brief
description: "Use when product pictures must be briefed before a shoot or an edit. You get the shots and angles, facts that must match the real item, one shared look and a pass check; nothing is generated."
argument-hint: "[product names, photos or listing page]"
---
# Product photo shoot brief

A brief that a photographer or retoucher can work from without guessing. It makes no images and invents no people.

## When to use

- Photos of one product or a range are needed for a listing, a launch or a page.
- Earlier photos came back with the wrong colour, the wrong variant or a mismatched set.

## Not for

- Writing a prompt for an image model. Use <<item:image-prompt-director>>.
- A generated clip or presenter. Use <<item:gen-clip-brief>>.
- Export limits for video and audio files. Use <<item:platform-specs>>.
- A synthetic model or face.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | light |
| scope | brief |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Read what exists: brand notes, the current listing, past photos, the sales channel. Ask only for what is missing: which products and variants, where the pictures appear, date, budget, who shoots.
2. Check the channel's current image rules on its own help page: background, ratio, pixel size, text and watermarks, props on the main picture. Write each with the page and date. What you cannot confirm goes in as `to confirm`.
3. Write a must-match list per product, from the physical sample or the maker's sheet: variant code, colour name, material and finish, size, count of parts (pieces, buttons, ports), logo position, orientation. This list is what stops a handsome picture of the wrong item.
4. List the shots. Keep only those that answer a buyer's question:

| Shot | Answers | Note |
|---|---|---|
| main | what is it | plain ground, whole product |
| angle or back | what else is there | same light as main |
| close detail | what is it made of | the finish or join that justifies the price |
| scale | how big is it | next to a ruler or a known object, size stated |
| in use | how is it used | real hands or person, only with a signed release |

5. Fix one look for the whole set: ground, light direction and softness, camera height, lens, crop margin as a share of the frame, shadow style. Say which shot may differ and why.
6. Note the hard surfaces. Metal and glass mirror the room, so ask for diffusers and a test frame. Dark on dark loses edges. For true colour, photograph a grey card or colour chart under each lighting setup.
7. Set retouching limits: dust and stray marks may go; colour, shape, size, texture and part count stay as on the sample. State file type, pixel size, colour profile, naming (variant code plus shot name) and the date.
8. Set claim limits: list what the pictures may state or imply, each with its proof. Name what they must not suggest through a badge, prop or staging: an unproven material, certification or performance rating, or an extra that is not in the box.
9. Add the pass check, then show the brief and wait for approval. Sending it or booking anyone is your action.

```text
[ ] variant and part count match the list
[ ] colour matches the sample in daylight
[ ] ground, angle and margin match across the set
[ ] no text, prop or logo the channel forbids
[ ] every stated or implied claim has proof; nothing shown that is not included
[ ] file name, size and profile as stated
```

## Stops

- No sample and no maker's sheet: leave the must-match fields blank and say so; never fill them from an old photo.
- A person appears and there is no release plan: drop that shot or agree one first.
- The brief is not approved: nothing is sent.

## Done means

- Each product has a must-match list and each shot answers a named question.
- One shared look, retouching limits, claim limits, delivery format and the pass check are written.
- Channel rules carry a source and date, or `to confirm`.
- A lesson about this range or channel was offered at wrap-up.

## Failure modes

- Judging colour on one uncalibrated screen: the returns start when buyers see the real thing. Compare with the sample.
- Shooting a whole range before one product passed the check. Approve a test set first.
- Asking for a mood instead of a setup: "premium" gets guessed; "one soft light, plain ground" does not.
