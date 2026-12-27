---
name: collection-entry
description: "Use when a short post, announcement, award, customer story or team profile must be put up, taken down or listed on the website. Same shape as earlier entries, no duplicates, dry run first."
argument-hint: "[add|update|remove|list] [entry title or name]"
---
# Collection entry

An entry is done when it is complete, not a duplicate, present in every language and visible everywhere it should be.

## When to use

- A news item, story or profile has to be added, changed, removed or listed.

## Not for

- One fact such as a phone number: <<item:content-edit>>.
- Writing the description of a picture: <<item:alt-text-guide>> holds the rules.
- Writing long prose such as a case study, or publishing in a live content system.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | light |
| scope | brief |
| roles | none |
| gate | plan, per-action |
| isolation | none |

1. Find how the collection is stored: data files, the entry template, any script that writes or validates entries, and every index that names an entry. For **list**, read and show id, title, date and group, then stop.
2. For **add**, show one intake form: title or name, date, category or group, body or role, image, image description, translation choice. Ask for every missing required field. Never fill a gap with a guess, least of all a date, title or client fact.
3. Say what each category or group means here before picking one. Ask about rules the code does not show, such as whether the newest featured entry is the one displayed.
4. Use the project's script as the only writer. With no script, offer to write one (fields as options, built id, duplicate refusal, dry run, every language file, list). If the user declines, edit every language file in the same change, using an existing entry as the pattern, and still run the duplicate search and show the exact change first.
5. Take the id from the project's scheme. Search all categories by title or name and by id. On a match, offer an update instead.
6. Dry run: show the exact records and files that would change. Write only after a yes.
7. **Update**: read the current record, change only the named fields, show old and new. **Remove**: show the record, search the tree for links and mentions, say what would break, remove it from every language, and delete its image only if nothing else uses it.
8. Keep language files in step in the same run. Per entry the translation is a machine draft marked for review, text the user supplied, or source language only. Personal names keep their spelling, with transliteration where the script differs. If a list view reads only one language, say so.
9. Images follow the project's ratio and size limits (portraits are often 4:5, but take the project's value). A replacement for a live image gets a new file name, or caches keep serving the old picture.
10. Mark each place done, not needed or to do: listing card, home page sections or tabs, existing mentions, sitemap, navigation. Where the collection generates one, write "generated".
11. Run the language parity check if there is one and `{test command}`, build, and look at both the list and the entry.

For a client who must not be named, use the role everywhere: text, image description, file name, address slug and commit message.

## Stops

- A required field is missing.
- The id or title already exists.
- A removal would leave links pointing at nothing and no replacement is agreed.

## Done means

- The records in every language match the dry run.
- The places list has no "to do" left, and the check passed.
- What was not rendered is reported as not seen.
- Offer any lesson about this collection at wrap-up.

## Failure modes

- The entry is written but missing from a tab or index, so nobody sees it.
- A second entry is created where an update was meant.
- A hand edit to one language file is lost or leaves the others behind.
