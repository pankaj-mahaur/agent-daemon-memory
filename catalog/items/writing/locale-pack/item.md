---
name: locale-pack
description: "Use when you work in a mixed or non-English language and want your shorthand, look-alike words and yes or no phrases read correctly. A blank sheet to fill."
---
# Locale pack

A short sheet that says how your own language mix should be read. Fill it from messages you really sent, not from memory of how the language works. The costliest trap is a word that is also an ordinary English word: it gets read the wrong way and nobody notices.

Keep the filled sheet in your own user data folder, out of shared repositories: it shows how and on what you work. Look for an existing sheet before making a new one. Then add one line to your personal instruction file that points to it and says to read it before acting on your messages.

Start with 10 to 20 rows. Add a row when a message was actually misread. Leave a table empty rather than guess.

## Fill in

- {language}: the languages you mix
- {output language}: the one that code, commits and documents stay in
- {reply language}: the one you want answers in
- {script}: the script you type in, such as native letters or Latin letters
- {register}: how blunt or short you write, and the reply style you want back
- {token}: a word or short form as you type it, with its other spellings
- {gloss}: what it means, in plain English
- {trap}: the wrong reading it invites
- {written}: a form that is spelled like a word in another of your languages
- {usual reading}: what a reader would first take it for
- {your meaning}: what you mean by it
- {tell}: the clue in the sentence that separates the two
- {phrase}: something you say to answer a proposed action
- {reading}: one of go, stop, not yet, or unclear
- {done heading}, {open heading}, {next heading}, {blocked heading}: your headings for a session summary
- {term}: a word that is never translated, such as a command, file, product or error name
- {reason}: why it stays as written

## Skeleton

```text
# Locale: {language}
Script: {script}
Register: {register}
Reply in: {reply language}
Code, commits and documents stay in: {output language}
Read a message for its intent. Typos are not a reason to send it back.
When a row does not settle the meaning, show your reading before you act.

## Words
| Token | Gloss | Trap |
|---|---|---|
| {token} | {gloss} | {trap} |

## Look-alikes
| Written | Looks like | Means here | Tell |
|---|---|---|---|
| {written} | {usual reading} | {your meaning} | {tell} |
```

```text
## Answers to a proposed action
| Phrase | Reading |
|---|---|
| {phrase} | {reading} |

Before anything that deletes, sends, pays or publishes, only a phrase
marked go counts, and it must answer that exact action. Silence, a
filler word or a change of subject is unclear.

## Summary headings
{done heading} / {open heading} / {next heading} / {blocked heading}

## Keep in English
| Term | Why |
|---|---|
| {term} | {reason} |
```
