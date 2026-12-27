---
name: nudge-loop
description: "Use when you send a screenshot of something already built and ask for one more small change to spacing, size, corners, borders or colour. Makes that tweak, checks it on screen and waits; typed only."
argument-hint: "[the page or component you are nudging]"
---

# Nudge loop: one screenshot, one line, one exact fix

Page or component: $ARGUMENTS

The failure this prevents is the word "still": the same complaint coming back because the check was wrong.
Nothing is committed in this loop. You say when to stop.

## When to use

- You steer visual work by sending a screenshot and a sentence, round after round.

## Not for

- A first build of a page or component.
- Choosing between several candidate looks. Use a bake-off, which compares them side by side.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | loop |
| size | light |
| stop.check | the user says the change is fine, says next or asks for a commit |
| caps | 3 rounds on the same item, perRun 0 |
| stagnation | the same complaint a second time: reproduce and find the cause before any new patch |
| cost-line | 0 |
| roles | none |
| gate | per-action |
| isolation | none |

One round:

1. **Study the image first, then the words.** Note the page, how wide the window is and what state it is in (hover, open menu, scrolled). The picture locates the fault; your line names it.
2. **Say the fix back briefly** only when the line can be read two ways. If the design file may say one value and you may want another, ask once which wins rather than guessing again.
3. **Split a note that holds several verdicts.** List each one. What you called working stays untouched.
4. **Fix exactly that.** Read it literally. A complaint about spacing changes the spacing and leaves the section's styling alone.
5. **See the result on screen yourself** at the width in the picture before you answer. After that, try any other size this edit can affect: a broken phone layout is how "still" most often returns.

| File | Read when: |
|---|---|
| references/visual-matrix.md | the note involves zoom, a phone, an empty screen or something a screenshot cannot show |

6. **Reply short:** what changed in one line per verdict, with a fresh capture or a link. Name the widths you checked. When an item comes back, name it and its round, for example "header gap, round 2 of 3". Skip the styling lecture unless you ask for it.
7. **Wait** for the next screenshot, "next", or "commit it".

**Trying is not keeping.** When you ask to see an idea, it stays only if you say so after looking. If you say remove it, take all of it out without arguing.

**The same complaint a second time** means the check was wrong, not the complaint. Stop patching. Reproduce it at the screenshot's exact width and state, and name the real cause: an old file still cached, a style class with no output, or a limit set by a containing element. At a third try on one item, stop and explain. An item that ends fine is `converged`; one stopped at this limit is `capped`.

## Stops

- Two readings of the line would change different things: ask.
- Before a commit.
- What was asked cannot be checked from here (feel, motion, sound, a real device): tell the user it is unverified, needs their own eyes and is not committed, then wait.

## Done means

You said it is fine, said next or asked for a commit, and the last change was checked at the screenshot's width and at the nearby widths. Temporary demo data is gone. Hand any lesson worth keeping to wrap-up.

## Failure modes

- Answering from the code without opening the page.
- Curing the complaint at one width while another size breaks.
- The browser still showing cached styles or pictures, so the change seems missing.
- Bundling extra "improvements" into a nudge.
- Arguing that it looks right instead of comparing at the screenshot's width first.
