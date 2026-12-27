# Gates, guards and dry runs

Read when: a gate, a guard or a dry run is the evidence.

## one-source: both sides from one input

- Looks like: expected and actual are computed from the same input, or copied from the code, so they agree even when it is wrong.
- Fix: derive the expectation from a source built another way, such as a hand-written value or an independent count.
- Canary: corrupt the shared input and expect red. Run a known good control beside it and expect green.

## comment-match: a comment or your own edit matches

- Looks like: a text search finds the wanted word in a remark, or in the lines the change itself added.
- Fix: ignore comments, and require the declaration or setting itself, not the absence of a bad word.
- Canary: leave only a comment that mentions it. The check must fail.

## text-not-behaviour: a line of source stands in for behaviour

- Looks like: the gate finds the call in the source and calls the feature working.
- Fix: make the real request or call, and read the result by another route than the client that wrote it.
- Canary: keep the line but make the call have no effect. The check must fail.

## early-refusal: a new refusal hides the old rule

- Looks like: a new check refuses first, so older tests that expect a refusal pass for the wrong reason.
- Fix: when you add an early refusal, revisit every test that expects one and assert the specific reason.
- Canary: disable the old rule. Its own test must fail.

## unreached-guard: protection that is never reached

- Looks like: the guard reads correctly in review, and no execution path runs it.
- Fix: mutate it (delete it, or throw inside it) and watch a test go red.
- Canary: the thrown error must surface in the result.

## dry-run-gap: a dry run without enforcement

- Looks like: the dry run succeeds, and the real run is refused or does damage a limit should have stopped.
- Fix: the dry run performs every check and limit and differs only at the final send or write.
- Canary: send an over-limit request in dry-run mode. It must be refused.

## stale-gate: not proven again before the step that cannot be undone

- Looks like: a gate that worked earlier has drifted, and a delete, migration or release goes through it.
- Fix: just before such a step, show the gate refusing again.
- Canary: with the final action switched off, give it a harmless input it must refuse. If it does not refuse, the real step does not run.

## name-exemption: an exemption keyed on a secret's name

- Looks like: a scanner allows a variable by name, and whatever real value sits there passes with it.
- Fix: exempt only known placeholder values, and never by length alone.
- Canary: put a realistic fake value beside the exempt name. It must be flagged.
