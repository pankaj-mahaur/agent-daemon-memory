---
name: section-wire-up-checklist
description: "Use when you just built a page section, such as FAQ or testimonials, and ask what you forgot before calling it done: menu, anchors, routes, sitemap, tracking, security policy, browser checks."
---
# New section wire-up checklist

Tick or skip each line with a reason. Cheap checks come first.

## Wire up

| Item | Check |
|---|---|
| Placed in the page or route table, inside the same error boundary as its neighbours | Search for a sibling's name; yours appears beside it |
| Navigation entry and its active-state ids | Scroll or navigate there: it highlights; the menu still fits a phone |
| Unique anchor id | Open the direct link in a new tab: heading clear of sticky headers |
| Sitemap for a new route (not for a fragment) | Search the sitemap output for the path |
| Title and description, one top heading per page, alt text | Read the page source and heading list |
| Security policy allows each new origin the browser calls (connect or matching directive) | Production-like run, console shows no blocked request |
| Lazy off-screen rendering (content-visibility) excluded or given a real placeholder size, with a comment | Jump to sections below it on first load |
| Analytics events for new actions, named as in the tracking plan | Watch the request or the tool's live view |
| Content in the data layer if that is the convention | Search the component for long literal text |

## Verify

| Check | How |
|---|---|
| Types, lint, tests | Read the exit code before opening the browser |
| Leftovers | Search touched files for old class names, hard-coded colours, one-off values; each hit needs a reason |
| Widths | Real browser at phone, tablet, desktop and around each breakpoint, with scrollbars visible (they take width) |
| Reduced motion | Turn it on and hard reload: content visible and still, no hydration error |
| Scripts off | Content still there, where the site promises that |
| Styles apply | Computed style on the real element; a missing or outranked class fails silently |
| Keyboard and zoom | Every control reachable with visible focus; nothing clipped at 200 percent |
| Production build | Use a separate copy if a running dev server owns the output folder |

## Report

Say what you saw, and list what was not checked. Source search and mocks do not replace the browser.

## Traps

- A new request works locally and is blocked in production: the policy was not updated.
- An anchor lands off because of a placeholder height or a scripted header.
- Jumping by script skips scroll observers and leaves the header in the wrong state: arrive as a visitor would.
