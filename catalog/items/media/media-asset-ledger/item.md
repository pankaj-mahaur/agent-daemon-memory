---
name: media-asset-ledger
description: "Use when you must prove where each clip, image, track or font came from, check if it may be published, or see if you already have it before generating again. Catalogues files with licence and cost."
---
# Media asset ledger

One append-only file that says where every asset came from, what you may do with it, and whether you already paid for it.

## When to use

- A project is collecting images, clips, audio, music, fonts, logos, captures or generated files.
- Someone asks where a file came from, whether it may be published, or whether it already exists.
- A folder of unrecorded files has to be taken into the record.

## Not for

- Only arranging folders for a video: use <<item:episode-pack-layout>>.
- Logging every generation attempt: keep a generation log. The ledger lists the files that exist.
- Backing up footage.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | light |
| scope | doc |
| roles | none |
| gate | per-action |
| isolation | none |

1. Look for an existing ledger in the project root and media folders, and continue it. Only if there is none, create `assets.jsonl`, one JSON record per line.
2. Record each asset the moment it lands. Origin written later is usually wrong.

```text
{"id":"a012","path":"media/city.mp4","type":"video","source":"<link, own recording, capture or generated: model id>","licence":"unknown","terms":"","prompt":"<prompt or description>","date":"2026-01-31","sha256":"","cost":0,"used_in":[]}
```

3. Hash the file, so copies and renames are still recognised.

```text
sha256sum media/city.mp4
```

4. Only append. To change a record, copy its whole current line, change what differs and append it: the last line per id replaces the earlier one entirely. A deleted file gets the same full copy with `"removed": true` added.
5. Before you make, buy or fetch anything, search the ledger. Only an exact match is reused directly: same hash, or same request with same settings. A look-alike is reused only as a stated choice, naming which one and why.
6. To adopt old files, add a line for each unrecorded one. Set what you cannot prove to `unknown`. Never guess a licence.
7. For stock items, record the terms page link. Build the credits file from the lines whose licence requires attribution.
8. Take logos from the brand's own download page. Do not redraw or generate them.
9. For a capture used as evidence, record the address and capture date. Mark a recreation as one, here and on screen.
10. Before release, build one table per project: asset, source or prompt, licence, cost, where used. Compare it with the files in the final edit.

Keep keys and account tokens out of the ledger. Read names, sizes and hashes of binary files, not their contents.

## Stops

- An asset in the edit has no line or an `unknown` licence: do not publish it until that is resolved or the asset is replaced.
- The terms forbid your use, for example commercial use: replace the asset.
- Fixing the record would mean editing old lines: append instead.

## Done means

- Every file in the final edit has a current line with a known source and licence.
- The credits file matches the attribution lines.
- No paid asset was bought or generated twice without a stated reason.

```text
jq -s 'group_by(.id) | map(last) | map(select(.removed != true and ((.licence // "") == "" or .licence == "unknown")) | .path)' assets.jsonl
```

An empty list means no current line has an unknown, empty or missing licence. It does not find files with no line at all; the comparison in step 10 does that.

## Failure modes

- "Free to use" written from memory, with no terms link to show later.
- A similar clip silently reused, so the wrong picture ships.
- Raw captures and generated files mixed, so a made-up image passes as proof.
