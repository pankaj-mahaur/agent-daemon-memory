---
name: design-md-template
description: "Use when a design tool or coding agent needs a one-page brand and design intent file before drawing screens, or new screens do not match the existing look."
---
# Design intent page

One page that says who the product is for and how it should feel. A design tool or agent reads it before drawing. It is not the rule book for tokens and components: when the two disagree, that contract wins, and you report the drift instead of editing either one quietly. Aim for about 2.5 KB filled. Save it as DESIGN.md in the repository root unless the project or tool expects another name.

Never write a raw colour value without its token name: generated code then hard-codes it.

## Fill in

Look for an existing intent or brand file first and update it rather than adding a second one.

When code already exists, fill from it:

1. Find the styling framework and its major version. Tokens may sit in a config file or in a theme block inside the stylesheet.
2. Read whole files, in this order: global stylesheet, root layout (font loading), theme config, component library config, one button, one input or card, the logo and asset folder.
3. Write each variable name with its resolved value beside it. Where the code says nothing, write "not defined".
4. Note whether a dark theme exists. Design and check each theme separately; inverting one does not make the other.
5. Mark a line you inferred from one screen only as "seen once", so that nobody takes an accident for intent.

Placeholders:

- {product}, {audience}, {tone}: the product's name, the people it is for, the voice that suits them.
- {three words}: the personality. Each needs a do and don't pair below, or it tells the tool nothing.
- {palette}: one line per role (background, surface, text, muted text, primary action, accent, caution, success): token name and value. Say which hues may carry small text (4.5:1 contrast) and which only large text or shapes (3:1). Colour is never the only signal.
- {display font}, {body font}, {type scale}, {smallest size}.
- {themes}: each theme that exists and its own values.
- {shared parts}: header, footer and floating widgets that new pages fit around.
- {base step}, {radius by part}, {shadow or hairline}.
- {component feel}: one primary action per view; how buttons, fields and cards behave in their states.
- {do and don't}: short concrete pairs.
- {allowed imagery}, {banned imagery}, {icon set}: name the set and only the icons the planned screens need. Add asset paths.
- {enter}, {exit}, {press}: durations. Reduced motion is respected.
- {three examples}: real screens, one line on what to take from each and, where it applies, what not to copy.
- {contract}: the file that governs code. If there is none, name the theme file or write "not defined".

## Skeleton

```markdown
# {product}: design intent
Feel and intent only. Code follows {contract}.

Audience: {audience}. Tone: {tone}.
Personality: {three words}.

## Palette
{palette}
Themes: {themes}

## Type and space
Display: {display font}. Body: {body font}. Scale: {type scale}; never under {smallest size}.
Spacing step: {base step}. Radius: {radius by part}. Depth: {shadow or hairline}.

## Components
{component feel}
Fit around: {shared parts}
## Do and don't
{do and don't}

## Imagery and motion
Use: {allowed imagery}. Never: {banned imagery}. Icons: {icon set}.
Motion: enter {enter}, exit {exit}, press {press}; honour reduced motion.
## References
{three examples}
```

## Check the page

- Put a competitor's name in place of the product's. A line about tone, personality or feel that is still true says nothing: make it narrower or delete it.
- Have the tool draw one screen that already exists, from this page alone, and lay it beside the real one. Each difference you mind is a missing or vague line; correct the page, not the drawing. With no screen yet, have it draw the first planned one and ask the user what looks wrong.
- If the tool only takes a notes field, paste the page as a short paragraph and run the same check.
