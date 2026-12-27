---
name: vendor-install-cards
description: "Use when a media task needs an outside tool or hosted service and you must know what to install and under which licence. Short route cards with official pointers."
---
# Vendor install cards

Read when: a video, voice or image job needs a suite or service you do not already have.

## How to use a card

Match the need, show the card's purpose, source, licence line, date, check and what is covered here, then stop. No card fits: say so, and never invent a package name or command. Install only after a yes, per project rather than globally, through a plugin or a lock file so it updates. Recheck any card older than 90 days. All cards checked on 2026-12-24.

## HyperFrames: video rendered from HTML

Source: the heygen-com/hyperframes repository on GitHub. Licence: Apache-2.0. Before use: recent Node.js and FFmpeg; review community skills before adding them. Covered here: nothing.

```text
npx skills add heygen-com/hyperframes
```

## Remotion: video written in React

Source: the remotion-dev/remotion repository on GitHub. Licence: its own, not open source by default. Free for individuals, non-profits, for-profit organisations of up to 3 employees and evaluation; other companies need a paid licence. Before use: read LICENSE.md against your headcount. Covered here: nothing.

```text
npx create-video@latest
```

## Motion Canvas: code-drawn animation

Source: the quickstart page on the Motion Canvas site. Licence: MIT. Covered here: nothing.

```text
npm init @motion-canvas@latest
```

## Manim Community: maths and diagram animation

Source: the installation page of the Manim Community docs. Licence: MIT. Before use: follow this edition's guide only; the other fork conflicts. Covered here: nothing.

## Whisper: local speech to text

Source: the openai/whisper repository on GitHub. Licence: MIT, code and weights. Before use: needs FFmpeg; create a virtual environment for the project and install inside it (on Windows its interpreter is `.venv\Scripts\python`). Covered here: nothing.

```text
python -m venv .venv
.venv/bin/python -m pip install -U openai-whisper
```

## fal: hosted image, video and audio models

Source: the MCP page in the fal model API docs. Licence: hosted service under its terms; each model has its own. Before use: check the model's price first; sign in through the browser and keep tokens out of chat. The vendor's line says `--scope user`, which adds the server to every project; `local` keeps it to this one. Covered here: cost checks before a paid job.

```print
claude mcp add --transport http --scope local fal https://mcp.fal.ai/mcp-relay
```

## ElevenLabs: voice, speech, dubbing and sound

Source: the elevenlabs/skills repository on GitHub. Licence: skills MIT; the service has its own terms. Before use: billed by use; cloning a voice needs that person's consent. Covered here: consent for voices, cost checks.

```text
npx skills add elevenlabs/skills
```

## HeyGen: avatar video and translation

Source: the heygen-com/skills repository on GitHub. Licence: skills MIT; the service has its own terms. Before use: billed against your plan; get consent for any real likeness. Covered here: consent and labels for likenesses, cost checks.

```text
gh skill install heygen-com/skills heygen-video
```

## VideoDB: hosted video ingest, search and editing

Source: the video-db/skills repository on GitHub. Licence: skills MIT; the service has its own terms. Before use: footage is uploaded to the service. Covered here: cutting footage on your own machine.

```text
npx skills add video-db/skills
```
