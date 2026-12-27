---
name: nudge-loop
description: "The screenshot loop for visual work: you send an image and one line, it fixes exactly that, checks it at the width the screenshot shows, and waits for your next nudge. Typed only."
argument-hint: "[the page or component you are nudging]"
disable-model-invocation: true
---
# Nudge loop: one screenshot, one line, one exact fix

Page or component: $ARGUMENTS

**Use when** you steer visual work by sending a screenshot and a sentence, round after round.
The failure this prevents is the word "still": the same complaint coming back because the check was wrong.
Nothing is committed in this loop. You say when to stop.

## One round

1. **Read the screenshot before the sentence.** Which page, which viewport width, which state (hover, open menu, scrolled). The line says what is wrong; the image says where.
2. **Restate the fix in a few words** only if the line is ambiguous. When the design's value and the value you want could differ, ask which is the target once; do not guess twice.
3. **Fix exactly that.** Read it literally. "There is a gap in between" means the gap, not a restyle of the section.
4. **Look at it yourself, at the screenshot's viewport,** before replying. Then check the other widths the change could touch: a fix that breaks mobile is the usual way "still" comes back.
5. **Reply short:** what changed in one line, plus a screenshot or the link. No explanation of CSS unless you ask.
6. **Wait** for the next screenshot, "next", or "commit it".

## Exit gate

You say it is fine, say next, or ask for a commit.

## Loop limits

The **same** complaint a second time means the check was wrong, not the complaint. Stop patching. Reproduce it at the screenshot's exact width and state, find the cause (a cached asset, a class that generated nothing, a parent constraint) and say what it was. A third round on the same item is a stop-and-explain.

## Stop and ask

- When two readings of the line would change different things.
- Before a commit.

## Done means

You said stop, and the last change was checked at the screenshot's width and at the nearby widths. Hand any lesson worth keeping to wrap-up.

## Failure modes

- Answering from the code without opening the page.
- Fixing the reported spot and breaking another viewport.
- A stale stylesheet or image served from cache, so the fix "is not there".
- Bundling extra "improvements" into a nudge.
- Arguing that it looks right instead of comparing at the screenshot's width first.
