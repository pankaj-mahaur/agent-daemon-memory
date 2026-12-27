---
name: glossary-sheet
description: "Use when people write the same name or term in different ways, or translators change words that must stay. Fill in a glossary: what to keep as is and the agreed spelling."
---
# Glossary and term list

One sheet per project, saved as a new file such as `docs/glossary.md`; look for an existing one first and extend it instead of replacing it.

Fill it from the site or the documents, not from memory. Leave an empty section empty, and write "open" for an unsure row, then ask whoever the name belongs to.

- Brand and product names are kept exactly, including capitals and spacing, even when the name is an ordinary word (say so in the note).
- Units and standard codes keep their official written form.
- A person's name stays in its original script, with a transliteration in brackets where the target script differs; the job title is translated.
- A preferred term records the chosen word, and the note lists words to avoid.

Check: every name in the source text has a row. Add a column per target language when forms differ.

## Fill in

- {term}: the word or name as written in the source
- {action}: keep or translate
- {preferred form}: how it must appear
- {note}: meaning, words to avoid, or "open"

## Skeleton

```markdown
## Brand
| term | keep or translate | preferred form | note |
|---|---|---|---|
| {term} | {action} | {preferred form} | {note} |
## Products and lines
| term | keep or translate | preferred form | note |
|---|---|---|---|
| {term} | {action} | {preferred form} | {note} |
## Technology and process names
| term | keep or translate | preferred form | note |
|---|---|---|---|
| {term} | {action} | {preferred form} | {note} |
## Organisations, standards and units
| term | keep or translate | preferred form | note |
|---|---|---|---|
| {term} | {action} | {preferred form} | {note} |
## People
| term | keep or translate | preferred form | note |
|---|---|---|---|
| {term} | {action} | {preferred form} | {note} |
## Preferred terms
| term | keep or translate | preferred form | note |
|---|---|---|---|
| {term} | {action} | {preferred form} | {note} |
```
