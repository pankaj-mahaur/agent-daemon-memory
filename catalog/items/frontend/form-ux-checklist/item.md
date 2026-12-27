---
name: form-ux-checklist
description: "Use when building or reviewing a web form: labels, autofill and phone keyboards, error messages, submit and delete behaviour, or browser extension overlays inside text boxes."
---
# Web form UX checklist

Read when: you build or review a web form. Each item has its own check.

## Fields

- [ ] Each field has a visible label tied by `for` and `id`; a placeholder is not a label. Check: click the label, the field focuses.
- [ ] `name`, `type`, `autocomplete` and `inputmode` match the data (email, tel, one-time-code, current-password, new-password). Codes use `inputmode="numeric"`, not `type="number"`. Check: autofill and the phone keyboard.
- [ ] Field text is at least 16 px on phones, or some phone browsers zoom on focus. Do not disable zoom. Check: focus on a phone.
- [ ] Required or optional is said in words, not by colour alone. Check: view the form in greyscale.
- [ ] Tab order follows the visual order and focus is visible. Check: tab through.

## Errors

- [ ] The field gets `aria-invalid` and `aria-describedby` pointing at a message that says what is wrong and how to fix it. Check: inspect the invalid field; its description is the message.
- [ ] The live region exists before the message is put in it. Check: the empty region is in the page before any submit.
- [ ] Validation runs on blur or submit, not at the first keystroke. Check: type one character; no error shows.
- [ ] Typed values survive any error, including a server error. Check: force a server error; the values remain.
- [ ] On submit, focus goes to the first invalid field or an error summary. Check: submit empty with a screen reader on.
- [ ] Length counters advise and never block or cut pasted text, unless storage has a hard limit that you state. Check: paste over the limit; nothing is cut.
- [ ] Paste works in password and code fields. Check: paste into the password and code fields.

## Submit and delete

- [ ] The button names the result (Save changes, Delete project) and stays enabled so that errors can be shown. Check: read the label alone; submit empty and errors show.
- [ ] Sending shows progress, blocks a second send and reports success or failure. Check: double-click submit on a slow network; one request is sent.
- [ ] Enter submits a single-line form. Check: press Enter in the only field.
- [ ] Leaving with unsaved work warns first. Check: edit a field, then close the tab.
- [ ] A destructive action asks for confirmation that names what is lost, with focus on Cancel and Escape cancelling. Check: press Enter twice, nothing is deleted.

## Writing-assistant overlays

- [ ] For dots or badges inside a text box, first reproduce in a clean browser profile to confirm an extension causes them. Check: they disappear in the clean profile.
- [ ] Set each assistant's opt-out data attributes, taken from its current documentation. Check: with the extension on, no badge appears.
- [ ] Only on short chat-style inputs, also turn off `spellcheck`, `autocorrect`, `autocapitalize` and `autocomplete`; long editors keep spellcheck. Browsers may ignore `autocomplete="off"`. Check: inspect the attributes on a chat input and a long editor.
- [ ] A shared input wrapper spreads the caller's props last. Check: with and without the extension, and on a phone.

## React spellings

`htmlFor`, `autoComplete`, `inputMode`, `spellCheck`; build ids with `useId`.
