# Verify fixtures

Small projects the verify engine's tests copy to a temp folder (test/verify.test.mjs).
JavaScript files end in `.txt` here so the repo's own `node --test` never runs them;
the copy step drops that suffix.
