---
name: nudge-loop
description: "The screenshot loop for visual work: you send an image and one line, it fixes exactly that, checks it at the width the screenshot shows, and replies in one line. Typed only."
argument-hint: "[the page or component you are nudging]"
disable-model-invocation: true
---
# Nudge loop: one screenshot, one line, one exact fix

Page or component: $ARGUMENTS

**Use when** you steer visual work by sending a screenshot and a sentence, round after round.
The failure this prevents is the word "still": the same complaint coming back because the check was wrong.
Nothing is committed in this loop unless you ask for it. It works through every nudge you have sent before it replies.

## One round

1. **Read the screenshot before the sentence.** Which page, which viewport width, which state (hover, open menu, scrolled). The line says what is wrong; the image says where.
2. **Restate the fix in a few words** only if the line is ambiguous. When the design's value and the value you want could differ, follow the design file if there is one, else your words, and say which.
3. **Fix exactly that.** Read it literally. "There is a gap in between" means the gap, not a restyle of the section.
4. **Look at it yourself, at the screenshot's viewport,** before replying. Then check the other widths the change could touch: a fix that breaks mobile is the usual way "still" comes back.
5. **Reply short:** what changed in one line, plus a screenshot or the link. No explanation of CSS unless you ask.
6. **Take the next nudge** if there is one. Otherwise the reply ends the round; it asks nothing.

## Exit gate

Every nudge sent so far is fixed and checked at its width.

## Loop limits

The **same** complaint a second time means the check was wrong, not the complaint. Stop patching and reproduce it at the screenshot's exact width and state, find the cause (a cached asset, a class that generated nothing, a parent constraint) and say what it was. A third round on the same item starts from the cause, written down in one line, never from another patch.

## Defaults

- Two readings of the line would change different things: take the one the screenshot shows, and name the other in the reply.
- You did not ask for a commit: nothing is committed, and the reply doesn't raise it.

## Done means

The last change was checked at the screenshot's width and at the nearby widths. Hand any lesson worth keeping to wrap-up.

## Failure modes

- Answering from the code without opening the page.
- Fixing the reported spot and breaking another viewport.
- A stale stylesheet or image served from cache, so the fix "is not there".
- Bundling extra "improvements" into a nudge.
- Arguing that it looks right instead of comparing at the screenshot's width first.
