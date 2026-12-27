---
name: template-component-reuse
description: "Use when the same HTML block is pasted into several views or new template markup is due. A fill-in reuse rule: search first, parameterise what repeats, leave one-offs inline."
---
# Template component reuse rule

A short rule for the project's instruction file, plus a table of the blocks that already exist. It covers server, static-site and component templates.

## Fill in

Look for an existing reuse rule or component list first and update it rather than adding a second one.

- {engine}: template engine or component framework, with its version.
- {folder}: where shared blocks live.
- {table}: where the block table lives, usually the file that holds this rule.
- {check}: the build and lint command.
- {repeat}: occurrences that justify extraction. Suggested: the second real one with the same structure.
- {name}, {file}, {params}, {used}: one table row per existing block.

## Skeleton

```markdown
## Markup reuse ({engine})
Before typing new markup, search the table below and {folder}.
1. A block does the job: use it. Small difference: add an optional
   parameter with a default. Do not copy the block.
2. Same structure {repeat} times, only data differs: parameterised block.
3. Static chunk shared by pages, no parameters: partial or include.
4. Used once: leave it inline.
Authoring: name it for what it shows. Required parameters first.
Optional parts render conditionally inside one structure. A missing
value renders nothing, never an empty wrapper. The caller passes data.
Same change: update the table. Run {check} and view every caller,
including one with the optional values absent.

| Block | File | Parameters | Used on |
|---|---|---|---|
| {name} | {file} | {params} | {used} |
```

Forms and scope traps, so check the row for your engine:

| Engine | Parameterised block | Static chunk | What the block can see |
|---|---|---|---|
| Jinja, Nunjucks | macro | include | an imported macro file does not get the page's variables by default: pass them as arguments |
| Twig | macro, or include with values | include | a macro does not see the current template's variables |
| Liquid | `render` with parameters | `render` | a `render` snippet cannot read variables you created outside it: pass them as parameters |
| Astro, component frameworks | component with props and slots | component without props | not the caller's local variables: pass them as props |

## Stops

- A block would need several on/off switches that change its structure: make two blocks instead.
- A change alters what existing callers render and nobody asked for that: stop and show which pages change.
- Extraction is wanted after a single use: leave it inline and say why.

## Done means

- No second copy of the structure remains: search for a distinctive class or attribute from it.
- The table matches the files in {folder}.
- {check} passes, and existing pages render the same unless the change was meant. Compare the built output before and after.

## Failure modes

- Visible codes such as `&lt;` on the page (`&amp;lt;` in the page source): the value was escaped by hand and then again by auto-escaping. First confirm that auto-escaping is on for this engine and file type, then pass plain text. If it is off, escape each value once, at output, inside the block (for example with the engine's escape filter). Do not switch escaping off; mark output as safe only for markup the project itself produces, never for user or third-party text.
- The block renders blanks on one page only: it relied on a page variable that was not passed.
- The parameters fit one caller and fight the next: it was extracted too early. Inline it and wait for the second case.
- Dozens of hand-written calls to one block, one per entry: the structure is shared but the data is still repeated in markup. Move the entries into a list and loop over it.
