---
name: episode-pack-layout
description: "Use when starting a video or episode, or when its files are scattered with several final copies. A folder layout with one master script, a claims ledger and a publish file."
---
# Episode folder layout

One video, one folder that owns it. First look for an existing folder for this video and for the project's own layout rules; follow them. A second, parallel structure is worse than an imperfect one. It installs as a new file at `docs/templates/episode-pack-layout.md`.

## Fill in

- {productions root}: the common folder for all videos
- {episode id}: a date or number plus a short slug, never reused
- {asset types}: what this series uses

## Skeleton

Adapt the names. Create a folder only when something goes into it.

```text
{productions root}/{episode id}/
  README.md        where things stand; points at the chosen final files
  script.md        the only master script
  claims.md        claim | source | checked or not
  qa.md            open and fixed quality issues
  assets/          {asset types}
  captions/
  renders/previews/
  renders/final/   one chosen file per output
  publish.md       title, description, thumbnail, links, release log
```

## Rules

- One master script and one claims file. A second copy drifts, and captions and claims stop matching.
- Editing the script does not change audio already recorded. Note which lines need a new take.
- A vertical cut of a longer video stays inside the parent folder and tells one complete story.
- Raw material and delivered files stay apart. The README names one file per output; no second set of finals.
- A changed decision is written into its home file, and any index that mentions it, before the work counts as done. After moving files, fix the links that pointed at them.
- Keep whatever is needed to render again. Ask before deleting. Temporary exports and caches are not assets.

## Closing an episode

Add a line to `publish.md`: what shipped, and each statement marked as one of `run by the agent`, `confirmed by the user` or `unverified`. If the user says it was uploaded, record that as confirmed by the user, even with no link, and do not upload again. An open quality issue stays recorded as open.
