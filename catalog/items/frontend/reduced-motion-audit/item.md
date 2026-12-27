---
name: reduced-motion-audit
description: "Use when a page with animation, loops, parallax, canvas or video must be checked under the reduce-motion setting, or content stays faded or blank for some visitors. Audits; does not design motion."
---
# Reduced-motion audit checklist

Prove that a page holds still, and stays complete, when the visitor asks for less motion. Mark each check pass, fail or not applicable, and note the evidence. Reduced motion means a finished still page, never missing content.

## Set up

Emulate `prefers-reduced-motion: reduce` in the browser developer tools, then hard reload. Flipping it on a loaded page proves little, because many scripts read the setting once at start. Run every route that has motion.

## Checks

**1. Load.** The page arrives complete and readable, nothing stuck faded or offset, and no server and client mismatch warning in the console. Pass: all of that holds.

**2. Continuous motion.** List every source: infinite CSS animations (spinners, marquees, pulse, ping), carousel or text-rotation timers, `requestAnimationFrame` loops, canvas and WebGL render loops, smooth-scroll drivers. A stylesheet override does not stop a script loop. Pass: each listed source is still or absent.

**3. Canvas is still.** Wait until something has been drawn, read the pixels twice about a second apart, and compare. Pass: identical and not blank. Two blank reads also match, which is a false pass. A WebGL canvas can read back blank after compositing, so compare screenshots there.

**4. Script tweens.** Watch opacity, colour and letter spacing. A library-wide reduced-motion switch often drops only transform and layout animation, and a CSS rule that shortens transitions does not reach script tweens. Pass: no fade over time unless it is a deliberate, written choice. Test the library you have; do not assume.

**5. Intro overlays.** Load with the setting on. Skipping the hold is not enough if the overlay still fades out. Pass: the overlay is absent or disappears at once with no fade, and the content is readable immediately.

**6. Video and animated images.** No moving autoplay: show a still poster and a control the visitor starts. Pass: nothing moves until the visitor starts it.

**7. Keyboard.** Tab through. Anything hidden or removed for reduced motion must not take focus, and animation helpers must not add focus stops in one mode only. Pass: focus order matches what is visible.

**8. Jumps.** Skip links, anchor links and scripted scrolls land at once, with no long glide. After an instant jump, check state driven by visibility observers, such as a shrunk or docked navigation. Pass: each jump is instant and that state matches the new position.

**9. Scripts off.** Disable JavaScript and reload. Server-rendered HTML shows the finished state; nothing sits at zero opacity waiting for a script to reveal it. Pass: all content is visible.

**10. Setting off again.** Motion still works, so the fix did not simply delete it. Pass: after a reload without the emulation, the listed motion runs.

## The trap that costs most

In server-rendered component frameworks, a reduced-motion hook can return unknown on the server and `true` on the first client render. If markup or an initial animation state branches on it, the two disagree: the framework warns or rebuilds, and content can stay invisible. Where the output must differ, use a value that stays false until the component has mounted. A branch that only affects hover behaviour is safe.

## Automating it

A check script that prints a failure and exits with status 0 passes in a pipeline or an agent loop. Make it exit non-zero on any failed check, and confirm it once by pointing it at a page you know fails.
