---
name: detect-field
description: "Use when setup depends on the domain of an unfamiliar directory, such as writing, media or education: guess it from file and folder names, confirm with the user, then choose a bundle or questions."
---
# Detect the project field

Read when: you must choose questions or a bundle for a project and do not yet know what kind of work it holds.

## Rules

1. List names only: top two folder levels, file extensions and counts. Open no file yet. Skip hidden, vendored and build folders, except the project's own agent skill folders.
2. Claim a field only on **two distinct signals**. Two files with the same extension are one signal.
3. A dependency list in a manifest may supply the second signal. It is the first content you read.
4. Name the guess and its evidence, then ask. The answer beats the guess. Record at most three fields.
5. Under two signals, say "no field found" and ask what the work is. Do not default to software.

Ask it like this:

```text
This looks like media work: .srt files and a voiceover/ folder.
Is that right? Is there a second field?
```

## Content, marketing and media

| Field | Name signals | Ask next |
|---|---|---|
| `writing` | manuscript/, chapters/, drafts/ | Who reads it, and is there a voice or style guide? |
| `marketing` | campaigns/, seo/, newsletter/, analytics package | Which channel, and what counts as a result? |
| `media` | video, audio or subtitle files, footage/, media libraries | Which output is wanted: video, images or audio? |

## Education and research

| Field | Name signals | Ask next |
|---|---|---|
| `education` | lessons/, exercises/, syllabus/, quiz files | Who learns, at what level, and how is it assessed? |
| `research` | .bib, .tex, papers/ | What question, and which sources count? |

## Building and running

| Field | Name signals | Ask next |
|---|---|---|
| `software` | source folders, package manifest, tests/ | Which command proves a change works? |
| `web` | index.html, pages/, a web framework config | Which browsers and screen sizes matter? |
| `mobile` | ios/, android/, mobile app config | Which platforms and store? |
| `data-ml` | notebooks/, .ipynb, data libraries | What data, and may it leave the machine? |
| `ai-apps` | prompts/, model or agent libraries, evals/ | Which models, and how is output judged? |
| `ecommerce` | shop/, cart/, checkout/, payment or shop libraries | Is there a test store and test payment mode? |
| `design` | tokens/, design files (.fig, .psd), stories | Where is the source of truth for the look? |
| `sales` | leads/, proposals/, outreach/, CRM library | Who is the buyer, and who sends messages? |
| `ops` | .tf files, terraform/, ansible/, k8s/ | Which environment is live? |

## Regulated fields, last

Check these after the others. A lone SECURITY file or a single cookie-banner package proves nothing.

| Field | Name signals | Ask next |
|---|---|---|
| `compliance` | compliance/, policies/, audit folders | Which standard, and who signs off? |
| `privacy` | consent or data-protection folders and libraries | What personal data is held? |
| `legal-finance` | contracts/, invoices/, ledger files | Which jurisdiction? |
| `wellness` | health or fitness libraries, meal or workout folders | Is any of this advice to a person? |

For these four, do not open records before the user says which files are safe to read.

## Suggested bundle

Field-specific bundles are not part of this catalog yet, so do not invent one. Suggest `core-discipline` for every field, adding `frontend` for `web` and `backend` for server-side `software` or `ops` work.

## The costly mistake

Reading a few files first and letting one vivid document decide the field. One contract template in a video project does not make it legal work. Names first, two signals, then ask.
