---
name: component-spec-template
description: "Use when you need a written spec for one UI component, before building or for handoff: anatomy, variants, sizes, state tokens, keyboard and announcements, content rules, open questions."
---
# Component spec

Use it before building, as the agreement, or after, as the record that matches the code. Skip it for a throwaway prototype or a native element used unchanged.

## Fill in

Find where the project already keeps specs and token names; follow that. A section that does not apply says "not applicable" with a reason.

- {name} and {job}: one line.
- {alternative}: when to use something else.
- {parts}: each marked required or optional.
- {variants}: named by intent (primary, destructive), not by colour.
- {sizes}: height, padding, type size, hit area. WCAG 2.2 AA sets a 24 px floor; about 44 px is comfortable for primary actions.
- {state changes}: what changes and what the user can still do. Add empty and selected where they exist.
- {tokens}: token names, never raw values.
- {role}: the element role and where the accessible name comes from.
- {announcements}: what assistive technology hears on change.
- {contrast and motion}: the colour pairs checked, and behaviour with reduced motion.
- {short examples}: one do and one do not.
- {keys}: each key and what it does, focus order, where focus goes after an action.
- {content}: label length, casing, wrap or truncate, room for translation, empty value.
- {questions}: each with who decides. An undecided point is not built.

## Skeleton

```markdown
# {name}
Job: {job}. Use something else when: {alternative}

## Anatomy
{parts}
## Variants and sizes
{variants}
{sizes}
## States
default, hover, focus, active, disabled, loading, error: {state changes}
| Property | default | hover | focus | active | disabled | loading | error |
|---|---|---|---|---|---|---|---|
| background, text, border, shadow, ring: one row each | {tokens} | | | | | | |
## Accessibility
Role and name source: {role}
Keys and focus: {keys}
Announcements: {announcements}
Contrast pairs and reduced motion: {contrast and motion}
## Content
{content}
## Do / do not
{short examples}
## Open questions
{questions}
```

Then compare the spec with the rendered component in every state, and change spec and code together.

The misses that cost most: loading that changes the width and shifts the layout, a disabled control that only fades with no reason available, and information shown on hover with no keyboard or touch way to reach it.
