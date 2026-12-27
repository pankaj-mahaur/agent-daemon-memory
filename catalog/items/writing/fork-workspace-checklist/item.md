---
name: fork-workspace-checklist
description: "Use when you copy an existing content or brand workspace to start another brand or product line. Lists what carries over, what must be decided again and how to find leftovers."
---
# Fork a brand workspace

Copy the working habits, re-decide the facts. Work on a copy; the source workspace stays untouched.

## Make the copy safe first

Before running anything in the copy, remove or replace env files, tokens and keys, account, publishing and tracking IDs, scheduled jobs and the git remote. A copied version-control history can still hold the source's keys and data, so delete the copy's history folder (only in the copy, after checking the path) and start a fresh one. Otherwise the new brand can post to, track into or push to the source brand's accounts.

## Carries over

Each row names the item or file that owns the detail. Keep the structure and check the wording.

| Constant | Owner |
|---|---|
| Folders by department | The workspace's doc map |
| Reading required before work starts | The instruction file |
| Which file handles which task | The doc map |
| One topic per file | The doc map |
| How choices are put to the user | The communication rules |
| Search existing notes before reading or writing | The instruction file |
| Review before anything ships (structure only) | The writing rules |
| Checks on generated material | The review checklist |
| How prompts for generation tools are built | The prompt rules |
| Notes the assistant keeps between sessions | The memory setup |
| Changelog of decisions and lessons | The changelog |
| Steps to rebuild the search index | The indexing notes |
| Installed marketing or content skills | The skill list |

## Decide again

Never carry these by default: record each in <<item:brand-profile>>.

- What leads each piece of content, and how much media it needs.
- The hardest subject to get right in media, and how to check it.
- Voice register, banned words, preferred terms.
- Which facts about the business are stated publicly.
- Claims about the product or service, with proof.
- Audience, busy periods, channels.
- Commercial terms, platforms and what moves people to buy.

A related brand may need the opposite answer, so settle each line afresh.

## Find the leftovers

1. List from the source: brand name, handles, domain, product words, banned words, preferred terms, claims.
2. Search the copy for each, in file names as well as text, ignoring case.
3. For each hit choose: replace, delete, or keep as a named comparison in one history file.
4. Open images, design files and other binaries and look for the source brand by eye. A text search does not see inside them.
5. Read the instruction file of the copy line by line. It is loaded every session, so one old rule there affects all work.
6. Check where memory notes and search indexes are stored; they often live outside the copied folder and are still the source's. Point the copy at new, empty stores. Never reset or clear a store the source also uses. Reset only one that sits inside the copy.
7. Make one real piece of content and read it for the source brand's habits.

## Done when

- No key, account ID, scheduled job, remote or history of the source is left in the copy.
- The search for source terms returns only the history file.
- Each "decide again" line has an answer or is marked unknown.
- The first piece passed the new review.
