# Writing a rule

Read when: you add or edit a hard rule in a design contract.

A rule has four parts: an id (R-1, R-2), an imperative sentence, its check and one why line. The check is a search command that must return nothing, a lint rule, a build gate, or the words "judgement, not machine checked". A rule with none of these is not accepted.

Good subjects are closed allowlists: colour, type, radii, motion easing and duration, shadow, icon stroke. Others: a forbidden list, one icon library, no new dependency inside a page section.

- Keep incident stories out; the why line carries the lesson.
- Run the check once when you add the rule. If it already finds matches, list them as deliberate or as work to do.
- Add a fidelity check: compare the rendered result with the approved design and call each difference a bug, deliberate, or needing a decision.
- Add one review line that asks the reviewer to run the checks.
- When the design moves, re-read your own workarounds and remove the dead ones.
- Look at the screenshot you take, in every theme and width you claim.
