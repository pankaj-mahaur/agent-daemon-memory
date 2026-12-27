---
name: design-lessons
description: "Use when a page or screen looks or moves wrong: anchor links land in the wrong place, blank without scripts, motion despite reduced motion, weak phone or dark layouts."
---
# Design and motion traps

## Lessons

| When | Symptom | Cause | Fix | Not when |
|---|---|---|---|---|
| Reduced motion was set once, on the Motion library's config wrapper | Fades and colour changes still ran | `reducedMotion="user"` stops transform and layout animation only; other libraries are not covered at all | Gated opacity, colour and spacing tweens one by one | Only movement needed to stop |
| Starting styles or markup depended on a reduced-motion hook | Those users got a hydration error or content stuck invisible | The server cannot know the setting, so its HTML and the first browser render differed | Rendered the same output first and applied the setting after mount | The page is rendered in the browser only |
| An entrance animation started from zero opacity | The section was blank with scripts off or before they loaded | The hidden start state shipped in the server HTML | Served the finished state and armed the animation after mount | The element does not exist until a user action |
| A scroll library pinned a node that the UI framework manages | Client-side navigation crashed | Pinning wraps the node in a spacer, so the framework no longer found it where it left it | Pinned a stable inner wrapper and reverted the effect on unmount | No framework re-renders the page |
| Sections skipped off-screen rendering (`content-visibility: auto`) | Jump links landed short or long on the first visit | Unrendered sections had a placeholder height | Excluded sections that are measured early, or aimed again after they rendered | Nothing scrolls to or measures them |
| A loading file was added at the root of a Next.js app router | Unknown pages answered 200 with `noindex`, not 404 | Streaming had sent the status before the not-found check ran | Removed it, or ran the existence check before streaming began | Status codes do not matter, as behind a sign-in |
| Loops and canvases ran everywhere | Battery and frame rate dropped | Nothing paused them off screen or under reduced motion | Started them on entering view, stopped them on leaving, and gave each a complete still state | The loop shows progress the person is waiting for |
| A hover effect sat on a full-width block | It fired while the pointer was only passing or dragging something else | The hit area was far wider than the words | Shrank the target to its content and gave hover-only content a static version | The whole row is the link |
| Only the filled screen had been designed | Offline, empty, stale and permission-denied screens were improvised in code | The states were never listed | Listed every data state per screen and drew each before building | The screen shows fixed text |
| A wide diagram was scaled to a phone | Labels could not be read | Shrinking kept the desktop structure | Drew a simpler diagram plus a list at 375 px | The picture has no text to read |
| The dark theme was derived by swapping colours | Tinted fills and blend modes looked muddy or vanished | Effects tuned for a light ground do not invert | Designed and looked at both themes separately | The product ships one theme |
| Generated mockups were accepted as layouts | Pages read like technical reports: tiny text, invented figures, no clear action | The generator filled space with plausible detail | Kept only the layout, wrote real copy, and chose one primary action per view | The mockup is a throwaway sketch |
| A full-page headless screenshot was used as proof | A fixed overlay or lazy images were missing | Tall captures do not behave like scrolling | Loaded lazy images eagerly for the tall capture, judged the overlay in a viewport-sized one, and looked at both | A viewport-sized capture is enough |
| A local HTML mockup was opened in an embedded file preview | It appeared unstyled | The preview did not load the linked stylesheet | Served the folder over a local server | All styles are inline |
