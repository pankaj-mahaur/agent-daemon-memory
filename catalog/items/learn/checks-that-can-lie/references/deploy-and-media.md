# Running builds and published files

Read when: a running build or a published file is the evidence.

## old-server: an old server answers for the new build

- Looks like: an earlier process still holds the port, so probes hit the previous code.
- Fix: run a single server while you verify, make each probed response say which build sent it, and look up which command started the process on that port.
- Canary: expect an identity that only the new build has. Any other identity fails the probe.

## user-sees-breakage: quick signals pass, the person sees it broken

- Looks like: status codes and file sizes are fine, but a video plays for zero seconds or a cache still serves the old image.
- Fix: verify the property a person sees (duration, the picture itself, the text on screen) against a known good control.
- Canary: feed in a deliberately broken file. The check must catch it.
