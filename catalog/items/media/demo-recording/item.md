---
name: demo-recording
description: "Use when someone wants a screen video of a web app flow. Explores the screens, rehearses a browser script with no recording, then captures with a visible pointer, captions and readable pacing."
argument-hint: "[flow and start page] [mp4|gif]"
---
# Demo recording

A scripted browser produces the video: explore, rehearse, capture, convert. A take that dies half way or flashes past is the usual waste, and rehearsal plus pauses prevent it. You need a browser automation library and a shell.

## When to use

- A demo, walkthrough or tutorial clip of a web app flow is wanted.
- A feature has to be shown to people who will not run it.

## Not for

- Checking that the app works. That is browser testing.
- A narrated animated explainer.
- Subtitles timed to a voice track: <<item:caption-pass>>.
- Letting someone click through the app themselves: <<item:preview-share>>.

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

1. Agree the story: start page, end state, demo account, data on screen, output format and file name. With no order given: entry, a look around, the main action, the visible result.
2. Set the stage. Use a non-production instance and a demo account, with data you can reset so take two starts the same. No real personal data, tokens or internal addresses on screen. Ask before anything that resets or submits data.
3. Walk through each screen before writing any code. For every control, write down how a script can find it and what kind of widget it really is. For choice lists, record the real choices and check whether the default entry is only a prompt to pick one. Note which inputs are mandatory and which controls only appear or unlock after an earlier action.
4. Write the script with a rehearse switch. Rehearsing records nothing but really advances through the flow: each step checks its target is visible, logs pass or fail with a label, and on failure lists the visible controls and exits non-zero. Fix and rerun until every step passes, then reset the data. In both rehearsal and capture, the script first closes cookie banners and first-run popups, before the first story step.
5. Capture only after a clean rehearsal. Record with the video size equal to the viewport (1280 by 720 is a good default). Draw a pointer and a caption bar as fixed page overlays that ignore mouse events, and add them again after every navigation or reload, once the new page has loaded.
6. Pace the actions so a first-time viewer can follow them. Bring the target into view without a jump, let the pointer travel to it rather than teleport, pause briefly before the click, and enter text visibly, key by key. Open a choice list only after the pointer has visibly arrived.
7. Hold the picture still wherever the viewer has something new to read: longest after a whole new screen, shorter after a small change, and once more at the end. Judge each pause by how much text appeared, then watch the take and adjust.
8. Keep captions under about 60 characters, one per major step, all in the same pattern (step number, then action). Clear them during long holds.
9. Close the browser context in a finally block: the video is only complete then. Copy the randomly named file to the agreed name, and ask before replacing one. A popup or new tab records its own file.
10. Convert to what was asked: mp4 (H.264, yuv420p pixel format) plays widely; for a gif, lower the frame rate and width and generate a palette. Then watch it, or pull a frame at each step.

| File | Read when: |
|---|---|
| references/stack-playwright.md | the script uses Playwright |

## Stops

- No non-production instance or demo account: ask before recording against live data.
- The flow would send mail, take money or delete something real: stop and ask.
- A step fails during capture: discard the take, rehearse again.
- Private data shows in a frame: discard the file and fix the stage.

## Done means

- The rehearsal passed every step and the take came from the same script.
- Frames show the pointer, correct captions, nothing private and nothing cut off.
- The file plays in the requested format and you gave its path.
- Lessons worth keeping (selectors, timing, stage setup) are offered at wrap-up.

## Failure modes

- A silent visibility check or an empty catch skips a broken step, and the video looks fine until nothing happens. Log every skipped step and fail the take.
- A field that looks like a text box or native select is a custom widget.
- Fixed waits on spinners and slow requests make takes differ. Wait for the visible result, and freeze random or time-based content.
- The video is too fast although each action is slowed: add holds, not only a global slow-motion delay.
