---
name: browser-qa-pass
description: "Use when a UI change needs clicking through in a real browser before release: does it work on screen, on phone widths and by keyboard, ending in evidence and a ship verdict."
argument-hint: "[URL or start command] [what changed]"
---
# Browser QA pass

Target: $ARGUMENTS

Try a change in a real browser before it ships, cheapest failing check first, and end with a verdict that carries its evidence.

## When to use

- A UI change is about to be released or reviewed, and someone asks whether it works on screen.
- A change touches data writes or permissions and needs a check against its own database.
- Skip it for backend-only or docs-only changes.

## Not for

- Checking written acceptance criteria and visual baselines: use the UI verification skill.
- Wandering through the product as a careful user to find surprises: that is exploratory testing.
- One fact from one page: a console probe is enough.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | the changed pages and one to three critical journeys |
| scope | the URL or start command given; widths 375, 768, 1440, and 320 for reflow |
| roles | none |
| gate | plan before the run; per-action before installing anything or changing data outside the test setup |
| isolation | a separate review database when the change writes data or touches permissions |

1. **Set up.** Read the repository's config and scripts and use what is there. List the ports in use, leave running servers alone and start yours on a free port, from a freshly built preview rather than the dev server. Check that the page title is your app. Attach console and network listeners before the first navigation. No new tool or browser download without the user's yes; an unavailable tool is "not run", with the reason. In a read-only mode, write the plan and stop.
2. **Isolate**, for writes or permissions. Create a review database and run the migrations on it (a failure is a finding). Seed one test user per role; never use real or autofilled credentials, and never point a server at a data copy kept for reading. Sign in once per role and confirm the identity by text on the page. In a read-only role, confirm no write request is sent.
3. **Acceptance table.** Before running, list each check with its expected result.
4. **First look.** Open every page the change touches. A page passes when the content it exists for is really there, not merely when the request succeeds. Keep what the console and network reported, and say which noise from outside services you set aside. Take a picture of the first screen, narrow and wide. Quote speed figures only when you measured them: good is LCP within 2.5 s, CLS 0.1 or less, INP 200 ms or less. INP needs real interactions, and a lab run is not field data.
5. **Use the change.** Work from the acceptance table. For each thing a person can now do, do it properly, then do it badly: wrong, missing or repeated input, an empty list, a refusing server. Follow the ways into and out of the changed pages. Where access differs by role, try both the allowed and the refused side, including after the session ends. Select by role, label or test id, never a style class. Wait for a role, text or response, never a fixed sleep. After a save, reload and read it back. Where a request must not go out, check the network log.
6. **Without a pointer.** On each changed page, use the keyboard alone: you can reach and operate everything, see where you are, leave whatever opens, and land somewhere sensible when the page changes under you. Then run an automated accessibility scan on the page and on whatever opens over it, and check landmarks, and contrast on the rendered pixels over images or gradients. A clean scan is not conformance: list manual items you skipped.
7. **Layout.** Each width, dark mode if present, reduced motion. Wait for fonts and images. Hover must not move the layout. Script a sideways-scroll check.
8. **Hidden content.** If answers or gated content appear later, check that the page and responses do not already contain them.
9. **File failures** as bugs: steps, expected, actual, evidence.
10. **Report** with this skeleton, then stop only the processes you started.

```text
Build and scope:
Viewports, tools, roles, states:
Checks (one line each, one label): seen in browser | HTTP or DOM only | tests or build only | not checked
Findings by severity:
Filtered noise, new suppressions, baseline updates awaiting approval:
Not tested:
Verdict: Ship | Ship with notes | Fix first
```

Order of viewport, theme, motion and input combinations: every width in the default theme first; then dark and reduced motion at 375 and 1440; keyboard once per changed page.

## Stops

- The app cannot be started or reached: say so and claim nothing about behaviour.
- A step would touch real data or real accounts.
- A new visual baseline is needed: show the differences and wait for a person to look.

## Done means

- Every row in the acceptance table has a result and an evidence label, "not checked" included.
- The verdict matches the findings.
- Usability is not claimed as passed; if asked, give a person a task list with a success signal for each task.
- Lessons worth keeping were offered at wrap-up.

## Failure modes

- Testing a stale or dev server instead of what ships.
- Calling the first load and the happy path a pass.
- Reporting one slow load as a bug: first compile and cold images are slow, so measure twice.
- Trusting a screenshot: it does not show that a control can be reached and used.
- A script sets a field value but the framework never sees it: type through the tool, or fire the input event and read the result back.
