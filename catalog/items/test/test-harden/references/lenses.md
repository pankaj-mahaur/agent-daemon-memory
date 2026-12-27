# The three lenses

Read when: you are reading tests for suspects and want concrete things to look for.

## Vacuous: can it fail at all

- The expected value is computed by the code under test instead of written down.
- The test is the only caller, so it does not show the product reaches the function.
- Seed data is never confirmed, so broken setup and a broken query both give an empty result.
- A refusal test passes because an earlier, newer guard now refuses first.
- A concurrency test is serialised by a lock nobody noticed.
- A pipe returns the last command's status, or a catch block eats the failure.

For probes, gates and text matching, the fuller trap list is the checks-that-can-lie reference.

## Drift: does the fake still match

- Compare required fields, reply shapes, admission rules and versions with the real contract today.
- A stale mock can fail before reaching the path the test is named for.
- Mock mode and real mode return the same shape: assert the required fields on the response.
- Assert what is returned, not only what was saved.
- Keep deliberately malformed fixtures, and confirm they are rejected for the intended reason.
- Keep three kinds of evidence apart in the report: fake producer, boundary double, real engine or service.

## Coverage theatre: does it assert anything that matters

- Only "was called" assertions, values printed or stored but never compared, snapshot-only tests.
- Tolerances so loose, or inputs so narrow, that the changed branch is never reached.
- Tests of trivial code added to raise a number.
- A focused test passes while a global threshold fails: report both.
