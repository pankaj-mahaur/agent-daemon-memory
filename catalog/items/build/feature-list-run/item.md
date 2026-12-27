---
name: feature-list-run
description: "Use when a software build is too big for one session. Splits it into deliveries you can try, keeps one run file, and has the next session confirm what the last one claimed before building on."
---
# Feature list run

Two things sink a build spread over many sessions. The session that wrote a feature is also the one that says it works, and problems between features surface only at the end. This run answers both: work arrives in deliveries that can be used, and a claim counts only after a session that did not write the code has confirmed it.

## When to use

- A project too large for one context: "build this whole app over several sessions", "work through these features overnight".
- An earlier long build said it was finished and was not.

## Not for

- A change or bug that fits one session.
- Exploring, where nobody can yet say what the software should do.
- Lists of documents, profiles or assets. Use <<item:checklist-harness>>.

## Steps

### Plan the deliveries

1. Ask who will use the software and what they do with it from start to end. Write that path down in a few plain sentences.
2. Cut the path into deliveries. The first one goes the whole way in the thinnest form, with real storage and a real way to start it, even if each stage does almost nothing. Later ones widen it. Put the riskiest unknown, such as an outside service or a hard calculation, in the first or second.
3. Under each delivery, list its features with a trial: what to do and what must then be seen. Include one trial of something going wrong.
4. Agree with the user which actions need a yes each time (commits, deploys, deletions, spending) and how much may be done before they look. Without another wish, that is one delivery or 4 sessions, whichever comes first.

### Keep one run file

Look for an existing one first. It holds everything a new session needs, so there is nothing to reconcile:

```text
Path: <what a user does from start to end>
Start and test: <the commands>
Needs a yes: <actions>
Look-in: <after which delivery or session count the user looks>

Delivery 1: <what can be tried once it is there>
- <feature> | trial: <do this, see that> | claimed / confirmed / reopened: <reason>

Next move: <one concrete action, with the file it starts in>
Learned: <what surprised, what was tried and failed>
```

A feature with nothing after its trial has not been built. The user may change features and trials at a look-in; a session on its own may only propose it under "Learned".

### Open a session by checking

5. Read the run file and compare it with the code: unsaved changes, and features that exist but are not claimed. The code is right where they differ, so correct the file.
6. Start the software and carry out the trial of everything marked claimed, working only from the trial's text. Mark each confirmed or reopened with what you saw. Reopened features come before new ones.

### Build

7. Take features from the current delivery only. Take several in one session if they touch the same code, and open no new one once about half the context is used, since checking and writing down need room too.
8. Run the tests and try each finished feature yourself, then mark it claimed. Update "Next move" whenever it changes, not only at the end, so that a session cut short loses little.

### Close a delivery

9. When all its features are confirmed, walk the whole path in one go as the user would, from a clean start with empty data. Fix what breaks between features here, before the next delivery is begun.
10. At a look-in, tell the user what they can now try and how, what is claimed but not confirmed, what was reopened, and what you propose to change in the remaining deliveries. Wait for the answer.

For an unattended night, run one full session with the user present first. Leave only work that needs no yes, and stop at the look-in.

## Stops

- A look-in is due.
- An action on the "Needs a yes" line comes up.
- A feature is reopened a second time: the design or the trial is probably wrong, so ask.
- The first delivery cannot be made to run from start to end. More features will not help.
- All deliveries are closed.

## Done means

- Every feature is confirmed by a session other than the one that built it. The last delivery gets one closing session for this.
- The path was walked from a clean start after the last change.
- The user knows how to start the software, and what was left out.

## Failure modes

- Deliveries cut by technical part, such as database first and screens last, so nothing can be tried for a long time.
- Confirming by reading the code or the last session's notes instead of doing the trial.
- Changing a trial to suit what was built.
