# Validators, rules and safety checks

Read when: a validator, threshold or safety check is involved.

- The veto applies whatever the upstream confidence. Add no skip for high confidence and no confidence floor that hides rejections.
- Deterministic limits are computed in code. Model output never replaces them.
- Widening an allowed value list is a behaviour change: list every consumer first.
- A change near a safety check leaves intact what it looks for, how its result reaches the caller and what it records.
- Keep the audit log free of debug lines.
- To prove a guard works, break it on a disposable copy and confirm a test fails.
