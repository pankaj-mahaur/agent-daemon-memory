---
name: form-autosave-contract
description: "Use when a long form or wizard saves while people type or keeps unfinished entries as leads, or an autosave wiped good data, stored junk or fired submit side effects."
---
# Form autosave contract

Autosave is a second Submit that runs hundreds of times on unfinished input. The costly trap: it goes through the submit code and sends the emails, or goes around it and skips the checks.

## Decide first

Write down which forms and fields autosave, what "saved" means, and who can see a partial record before submit. Then list every side effect of submit: emails, alerts, redirects, status changes, publishing, counters, analytics conversions. Mark each one submit only. Without that list, stop.

## Server rules

1. **One validator, one writer.** Autosave calls the same server function as the button, with a mode flag. A second "light" endpoint drifts in rules and permissions.
2. **Branch on the mode before every side effect.** Autosave mode returns before the first one.
3. **Check ownership every time.** The record id sent by the client proves nothing.
4. **Skip a value that fails validation** and keep the stored one. Be strictest where a bad value destroys something: a partly typed phone, email, price or date never replaces a good one. A field emptied for a moment erases nothing, unless clearing it is a deliberate, valid act.
5. **Missing required fields are allowed** in autosave mode; values that are present must still be valid. Otherwise one new required field makes every autosave fail.
6. **An empty optional number is null,** not zero.
7. **One open draft per person and form:** a unique constraint on form plus user (or session) key, covering open drafts only, updated in place, so two tabs cannot create two drafts. A converted draft no longer blocks a new one.
8. **A late autosave does nothing.** If it names a converted draft, or carries an older revision than the stored one, it changes and creates nothing. The server raises the revision on each write and the client sends back the last one it got.

## Reply and client

- Reply in JSON only: ok, per-field errors, saved time, record id. Never a redirect or a page.
- Show "saving", "saved" or "not saved" from that reply alone. A login page returned with status 200 is not a save.
- Save after a pause in typing (start at 1 to 2 seconds and tune) or on leaving a field.
- Keep one request in flight per form. A newer change waits, then sends the latest state. Ignore stale replies.
- Submit wins over a pending autosave.

## Privacy and leads

- Keep no personal data in local storage. To survive a reload, keep only non-identifying choices there, or keep the draft on the server tied to the session.
- For leads, say before submit that details are saved, collect only what a follow-up needs, and give drafts an expiry.
- Whether unsent details may be kept at all depends on consent and privacy law where your users are. Get that decision from whoever owns privacy before building it.

## Caps on a public form

- Count new records, not updates. Saving your own existing draft is free; inserting costs.
- Cap per session, per day for the whole site, and per visitor only when the visitor can be identified reliably.
- Never put all unidentified visitors in one per-visitor bucket: one of them then blocks the rest.
- A cap can refuse a real lead; no cap lets a script fill the table. State which you chose.

## One conversion point

A draft becomes a real record only in the submit path. It marks the draft converted, so it is not followed up twice, and runs the submit side effects once.

## Done means

- Type half an email over a saved one: the stored value is unchanged.
- Autosave sends no message and changes no status.
- An autosave that arrives after submit changes nothing.
- Several autosaves then submit give one record and one conversion.
- Past the cap a new insert is refused while updates still work.
