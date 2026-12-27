---
name: brand-rules-file
description: "Use when every AI image, clip and voiceover of a brand must show the same face and product and use the same voice. A fill-once file: cast wording, product details, voice settings, consent, label."
---
# Same face, product and voice in AI media

The rules every picture, clip and voiceover for one brand must obey. Load it before writing any prompt or script: a model remembers nothing between generations.

Not for voice, claims, buyers and channels as written decisions (<<item:brand-profile>>), logo, palette and type (<<item:brand-guidelines>>) or the look of one video (<<item:video-design-spec>>).

Look first for an existing rules file (search for "brand", "voice" and "claims" in the docs) and extend it. Otherwise save this as `docs/media-rules.md`. Write "none" or "undecided" rather than inventing a rule.

## Fill in

- {brand}: the brand and what it sells, in one line
- {feel}: three words it should feel like, and one it must never feel like
- {cast}: recurring people or characters, with the reference files that define each
- {consent}: who agreed to their likeness or voice, for what use and until when
- {identity block}: the exact wording repeated in every prompt that shows the cast
- {product lock}: reference files and the details that must not change
- {allowed claims}: claims you can back, each with where the proof is; point to the brand profile file if it holds them
- {banned claims}: claims never to make
- {banned words}: words to avoid, each with a replacement, or the same pointer
- {look}: light, colour, settings and styling to use
- {never show}: props, scenes, logos and topics that are out
- {voice}: voice source and settings, languages, tone
- {pace}: words per second, timed by reading a script aloud
- {on-screen text}: fonts, spelling of names, caption style
- {disclosure}: when and how output is labelled as AI-made or as an ad
- {refusals}: wording a generator rejected, and what worked instead
- {approver}: who signs off, and the date this file was last checked

## Skeleton

```markdown
# Media rules: {brand}
Feel: {feel}
## People
Cast: {cast}
Consent: {consent}
Repeat in every prompt: {identity block}
## Product
Lock: {product lock}
## Words and claims
Allowed, with proof: {allowed claims}
Never claim: {banned claims}
Avoid -> use: {banned words}
## Picture and sound
Look: {look}
Never show: {never show}
Voice: {voice}
Pace: {pace}
On-screen text: {on-screen text}
## Release
Disclosure: {disclosure}
Known refusals: {refusals}
Approver and date: {approver}
```

Three checks keep the file useful:

- The product lock names visible features (overall shape, number of parts, label text, colour, finish), not "keep it accurate". Attach the reference and state these in the prompt, then compare the output with the reference part by part.
- A claim with no proof location is a banned claim until someone supplies it.
- No consent entry, no likeness or cloned voice. Check the disclosure rules of each platform and market when you publish; they change.
