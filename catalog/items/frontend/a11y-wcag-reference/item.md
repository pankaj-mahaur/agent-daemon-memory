---
name: a11y-wcag-reference
description: "Use when you ask what the accessibility standard requires of a control, such as a combobox, toggle switch or dialog, or whether something counts as a failure: criterion, level, how to check."
---
# WCAG 2.2 AA component checks

Read when: you build or review a component, or need the criterion behind a finding.

This is a selection of the criteria that come up most in components, not the full AA set. Passing every row here does not show AA conformance; take the full list from the W3C Recommendation "Web Content Accessibility Guidelines (WCAG) 2.2" on w3.org.

Criterion numbers and levels were checked against the W3C text on 2026-12-26. Quote the W3C wording, not this summary, when a finding is disputed.

## One component, in order

1. Pick the role. Use the native element before a custom role.
2. Can it be perceived? Then operated, then understood.
3. Do its name, role, value and status messages reach assistive technology?
4. Check each row with the keystroke or tool it names, on the rendered component.

## Perceivable

| Criterion | Check | How |
|---|---|---|
| 1.1.1 A | images and icon-only controls have a text alternative; decoration is hidden; no "image of" prefix | accessibility tree |
| 1.2.2 A | prerecorded audio in video has captions | play it muted |
| 1.3.1 A | headings, lists, tables and labels exist in markup | heading outline |
| 1.3.5 AA | inputs about the user expose their purpose (such as an `autocomplete` token) | inspect each field |
| 1.4.1 A | colour is never the only carrier of meaning | greyscale view |
| 1.4.3 AA | text 4.5:1; large text 3:1 (from 24 px, or about 18.66 px bold) | measure rendered colours |
| 1.4.4 AA | text resizes to 200% with nothing lost | browser zoom |
| 1.4.10 AA | reflow at 320 CSS px wide (1280 at 400% zoom), no two-way scroll except tables, maps and the like | narrow the viewport |
| 1.4.11 AA | control boundaries, states and meaningful graphics 3:1 | measure against neighbours |
| 1.4.12 AA | user text-spacing overrides clip nothing | apply spacing overrides |
| 1.4.13 AA | tooltips and other content shown on hover or focus can be dismissed, can be hovered and stays until no longer needed | open it, move the pointer onto it, press Escape |

## Operable

| Criterion | Check | How |
|---|---|---|
| 2.1.1 A, 2.1.2 A | everything works by keyboard; focus is never trapped | Tab, Shift+Tab, Enter, Space, arrows, Escape |
| 2.2.2 A | moving or auto-updating content can be paused, stopped or hidden | watch it |
| 2.3.1 A | no more than three flashes a second | watch or record |
| 2.4.1 A | a skip link or landmarks bypass repeated blocks | first Tab |
| 2.4.2 A, 2.4.4 A | page has a title; link purpose is clear | read the list of links |
| 2.4.3 A | focus order follows meaning | Tab through |
| 2.4.6 AA | headings and labels describe their topic or purpose | read the headings and labels on their own |
| 2.4.7 AA | focus is visible | Tab through |
| 2.4.11 AA | focused element is not entirely hidden by sticky bars or overlays | Tab down a scrolled page |
| 2.5.3 A | accessible name contains the visible label | compare tree and screen |
| 2.5.7 AA | dragging has a single-pointer alternative | try by clicks only |
| 2.5.8 AA | targets at least 24 by 24 CSS px | measure the box |

2.5.8 exceptions: enough spacing around a small target, another control doing the same, a target inline in text, an unchanged browser default, or an essential presentation. 44 by 44 is 2.5.5, level AAA: a good aim, not an AA failure.

2.4.13 Focus Appearance is AAA. Do not cite 2.4.11 for how a focus ring looks. 2.3.3 (turning off interaction motion) is AAA too; honour the reduced-motion setting anyway.

## Understandable

| Criterion | Check | How |
|---|---|---|
| 3.1.1 A | page language is set | read the `lang` attribute |
| 3.2.1 A | focusing a control does not change the context | Tab onto each control |
| 3.2.2 A | changing a value does not change the context unless the user was told first | change selects, radios and fields |
| 3.2.3 AA, 3.2.6 A | navigation and help stay in consistent places | compare several pages |
| 3.3.1 A, 3.3.2 A | errors are identified in text; inputs have labels or instructions | submit bad input and read the error text |
| 3.3.3 AA | a known correction is suggested | submit a near-miss value |
| 3.3.4 AA | legal, financial or stored-data submissions can be reversed, checked or confirmed | walk the submit flow with test data |
| 3.3.7 A | nothing already given in the same process is asked for again | go through the whole process |
| 3.3.8 AA | sign-in needs no memory or puzzle test without an alternative; paste and password managers work | paste into the sign-in fields |

## Robust

| Criterion | Check | How |
|---|---|---|
| 4.1.2 A | name, role and value are exposed | read them in the accessibility tree |
| 4.1.3 AA | status messages are announced without moving focus (a live region) | trigger one with a screen reader on, or inspect the live region |

4.1.1 Parsing was removed in 2.2. Do not report it.

Dialog pattern (practice, not one criterion): focus moves in, stays while open, Escape or a close button leaves, focus returns to the trigger. Menus return focus to their trigger.

## Platform mapping

| Intent | Web | SwiftUI | Compose | React Native |
|---|---|---|---|---|
| Name | label element first, else aria-labelledby or aria-label | accessibilityLabel | contentDescription (graphics), visible text otherwise | accessibilityLabel |
| Extra hint | aria-describedby | accessibilityHint | onClickLabel names the action | accessibilityHint |
| Role | native element, else role plus key handling | accessibilityAddTraits | role in semantics | accessibilityRole |
| State | aria-pressed, aria-expanded, aria-checked | traits, accessibilityValue | stateDescription | accessibilityState |
| Live update | aria-live | AccessibilityNotification.Announcement | liveRegion, LiveRegionMode.Polite | accessibilityLiveRegion on Android; AccessibilityInfo.announceForAccessibility elsewhere |

Platform touch guidance is larger than WCAG: 44 by 44 pt on Apple platforms, 48 by 48 dp on Android. Report it as platform guidance, not as a WCAG failure.

## Traps

- A div with a click handler and no role, focus or key handling.
- An error shown only by a red border.
- A modal that lets focus reach the page behind.
- ARIA added over an element that already does the job.
- A clean automated scan taken as proof: it misses keyboard behaviour, meaning and much contrast over images.
