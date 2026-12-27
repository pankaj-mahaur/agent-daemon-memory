# Unit tests

Read when: a test suite is the evidence that something works.

## only-caller: the test is the only caller

- Looks like: the function or component is well covered, yet nothing in the product reaches it.
- Fix: assert that each entry point has a caller outside the tests, each page or route is linked, and each control appears in the really rendered output.
- Canary: remove the registration or the link. A test must fail.

## reply-ignored: state is checked, the reply is not

- Looks like: the row is stored, the test is green, and the handler crashes after the write.
- Fix: assert the reply (status and body, or return value) as well as the stored row.
- Canary: make the handler throw right after the write. The test must fail.

## serialised-race: concurrency that runs in single file

- Looks like: a race test passes because every worker uses one login and the server locks per session, so requests queue.
- Fix: give each worker its own login, and prove that a race can be seen.
- Canary: take out the protection under test. The action must now happen twice. If it still happens once, the requests are not overlapping.

## tidy-data: test data unlike the real data

- Looks like: a new validator or allow list passes its tests and then rejects real records.
- Fix: before shipping the rule, count what it would refuse in real data, and explain each refusal.
- Canary: keep two cases side by side, a real-shaped record the rule must accept and one it must refuse.

## look-only: assertions that only look

- Looks like: values are read or logged, and nothing stops the run when they are wrong.
- Fix: compare each value with an expected one and fail on a difference.
- Canary: change one expected value. The run must exit non-zero.

## shared-control: a control built with the tested code

- Looks like: the control and the subject pass through one function, so they move together.
- Fix: type the control by hand as a literal.
- Canary: alter that function. The control stays put and the test goes red.

## seed-missing: the setup never landed

- Looks like: an insert failed, so an "expects nothing" assertion passes. A broken query returns the same nothing.
- Fix: assert that the seeded records exist before the real assertion, and rerun any check that ran before its subject existed.
- Canary: make the seed fail. The test stops with a message about the seed.

## wide-cleanup: cleanup wider than the test

- Looks like: teardown removes by pattern and takes records the test never made, hiding what a later check needs.
- Fix: register the undo, keyed to exact records, before the change.
- Canary: add a look-alike record the test did not create. It must survive, and a failed undo must be reported.
