---
name: trustworthy-text-in-frame
description: "Use when a picture or video frame needs exact words, such as a name, price, quote or credit: generate the visual without lettering and composite the text with code."
---
# Exact text in frame

## Rule

Any text that must be exact is never left to a generative image or video model. That covers names, prices and attributions first, then figures, dates, quotes, legal lines, commands, step numbers and web addresses.

1. List every string that will appear, each copied from its source of truth, not from memory or a model.
2. Generate the visual with no lettering and calm space where the text will sit, clear of faces.
3. Composite the text with code: an image library, markup or vector text, or the video tool's text filter. Keep the strings in the build file, so a fix is one edit and a rebuild.
4. On a busy background, stack background, then a semi-transparent tint or bar, then text.
5. View a still at the size people will see it (a phone by default). Read each string character by character against the source, and check that capitals and descenders are not clipped.

## Why

A model draws letter shapes and does not guarantee spelling. One wrong name or price is an editorial, legal or money error. Re-rolling until it looks right fails twice: a glance misses a single wrong letter, and each new variant changes the text again.

## Exceptions

- Decorative lettering that carries no meaning.
- A short, non-critical headline of a few words, only with a model you have tested on such text, and each output still read against the source. Put the literal string in the model's text field if it has one, and prefer one to three words. A vendor's claim of good text is not a test.
- Names, prices and attributions are never an exception.
- Exact text does not make a recreated post or page real: label it as a recreation.
