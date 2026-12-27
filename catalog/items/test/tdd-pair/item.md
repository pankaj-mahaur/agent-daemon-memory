---
name: tdd-pair
description: "Use when important logic or a bug fix should be built test-first with separate agents for tester, implementer and validator, so the code author does not write the test that judges it. Experimental."
argument-hint: "[behavior or bug] [test command]"
---
# Test-first with split roles

One role writes a failing test, another makes it pass, a third checks that the test really guards the behavior. It is not proven to beat a single-agent test-first loop, and it costs more.

## When to use

- A critical path, complex logic or bug fix where one author would tend to write tests that confirm their own assumptions.
- The user asks for a separate test writer and implementer.

## Not for

- The ordinary one-agent test-first loop.
- Adding tests to code that already exists, or throwaway and config-only changes.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | loop |
| size | small |
| scope | one public interface, an agreed behavior list |
| roles | none |
| gate | plan on the behavior list; per-action for anything outside the working copy |
| stop.check | every listed behavior has a passing test that fails when the code is broken on purpose |
| caps | 5 behaviors; perRun 21 |
| cost-line | 15+6 |
| stagnation | one behavior sent back more than 2 times |
| isolation | workspace |

1. Before the first test, settle with the user which interface callers will use and a short ranked list of results they can observe there. The list says what happens, not how to build it, and the user approves it. Name tests with terms the codebase already has. If the host cannot give each role a fresh context, say the split would be nominal and use one loop.
2. Take the list one entry at a time. All three roles finish an entry before the next test is written, because a finished round can change the interface or the ranking.
3. Tester, a fresh context: gets the interface and the behavior, no implementation or plan for one. Writes one test through the public interface with one logical assertion, runs it with {test command} on that test alone, and shows it failing because the behavior is missing. A typo or import error does not count. It hands over the test and the output.
4. Implementer, another fresh context: writes the smallest code that passes, with nothing speculative, and leaves test files as they are. It runs that one test, then the whole suite with {test command}, and hands over the output. A test that looks wrong goes back to the tester with the reason.
5. Validator, a third context: check the test file is unchanged since the tester's handover. Rerun the test on the real code and see it pass. Then, in a scratch copy, break the new code (invert the condition, return a constant, delete the branch) and confirm the test fails. Look for code that matches the test's exact values; if found, ask the tester for a second example. A test that stays green goes back.

The validator then judges what each test depends on. It should still pass after the inside of the code is reorganised with the same behavior, and it should learn the result the way a caller would. A test tied to how the work is done inside goes back. A stand-in is acceptable only where the real dependency is outside your control or would make runs unrepeatable, and the handover says which were used and why.

6. Repeat for the next behavior.
7. Tidy up only after every listed behavior passes, starting with whatever the handovers showed to be awkward. Make one change, rerun {test command}, and undo the change if anything fails. Tests stay as they are, and a new behavior goes on the list first.

The run is `converged` when the stop check holds and `capped` when a cap is reached first.

## Stops

- One behavior bounces more than 2 times: the behavior or interface is unclear, so ask the user.
- The test cannot be made to fail for the right reason: report it.
- The cap is reached: report which behaviors remain.

## Done means

- Each behavior has a test that was seen failing, then passing, then failing again on broken code.
- The whole suite passes with {test command} and the scratch copy is removed.
- The report says `converged` or `capped`, with what remains.
- Lessons about the interface or weak tests are offered at wrap-up.

## Failure modes

- The tester guesses an internal design and the test forces it on the implementer.
- A "red" from a broken setup is taken as a real failure.
- Three roles are spent on a trivial change.
