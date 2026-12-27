---
name: platform-specs
description: "Use when a video or audio file, or a post caption, must fit a platform's limits or loudness targets: Instagram Reels, YouTube and Shorts, TikTok ads, Spotify, podcast, broadcast."
---
# Platform delivery specs

Last checked: 2026-12-24. Organic uploads and ads have separate limits. Verify at use: a row older than 90 days is opened at its source before you rely on it. A platform or field with no row is unknown, so look it up; do not guess.

For several platforms from one master, take the tightest value only for hard limits (length, file size, true-peak ceiling). Loudness, bitrate and ratio are targets or recommendations: export a separate version per platform.

## Confirmed rows

Sources are official pages, named by publisher and title. Addresses to open: YouTube upload encoding settings, Instagram media publishing reference and Spotify loudness normalization.

```print
https://support.google.com/youtube/answer/1722171
https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/media
https://support.spotify.com/us/artists/article/loudness-normalization/
```

| Platform (class) | Field | Value | Checked | Source |
|---|---|---|---|---|
| YouTube (wide) | container, video | MP4 with fast start; H.264 High, progressive, 4:2:0 | 2026-12-24 | YouTube Help, upload encoding settings |
| YouTube (wide) | audio codec | AAC-LC, 48 kHz | 2026-12-24 | same page |
| YouTube (wide) | stereo audio bitrate | 384 kbps | 2026-12-24 | same page |
| YouTube (wide) | SDR 1080p bitrate, 24-30 fps | 8 Mbps | 2026-12-24 | same page |
| YouTube (wide) | SDR 1080p bitrate, 48-60 fps | 12 Mbps | 2026-12-24 | same page |
| YouTube (wide) | SDR 2160p bitrate, 24-30 fps | 35-45 Mbps | 2026-12-24 | same page |
| YouTube (wide) | SDR 2160p bitrate, 48-60 fps | 53-68 Mbps | 2026-12-24 | same page |
| YouTube (wide) | frame rate | as recorded | 2026-12-24 | same page |
| YouTube Shorts (short vertical) | shape and length | square or vertical, up to 3 minutes | 2026-12-24 | YouTube Help, Shorts up to three minutes |
| Apple Podcasts (audio only) | loudness | -16 LKFS, plus or minus 1 | 2026-12-24 | Apple Podcasters Support, audio requirements |
| Apple Podcasts (audio only) | true peak | not above -1 dBFS | 2026-12-24 | same page |
| Spotify music (audio only) | loudness | about -14 LUFS | 2026-12-24 | Spotify for Artists, loudness normalization |
| Spotify music (audio only) | true peak | below -1 dBTP; below -2 if louder than -14 LUFS | 2026-12-24 | same page |
| Broadcast, EBU | programme loudness | -23 LUFS | 2026-12-24 | EBU R 128 |
| Broadcast 16:9, EBU | action safe margin | 3.5% each edge | 2026-12-24 | EBU R 095 |
| Broadcast 16:9, EBU | graphics safe margin | 5% each edge | 2026-12-24 | EBU R 095 |
| YouTube (API) | title length | 100 characters at most | 2026-12-26 | YouTube Data API, videos resource |
| YouTube (API) | description length | 5,000 characters at most | 2026-12-26 | same page |
| Instagram Reels (API publishing) | container and codecs | MOV or MP4; H.264 or HEVC, progressive, 4:2:0; AAC up to 48 kHz | 2026-12-26 | Meta for Developers, IG User Media reference |
| Instagram Reels (API publishing) | length | 3 seconds to 15 minutes | 2026-12-26 | same page |
| Instagram Reels (API publishing) | file size | 300 MB at most | 2026-12-26 | same page |
| Instagram Reels (API publishing) | ratio and width | 0.01:1 to 10:1, 9:16 recommended; up to 1920 px wide | 2026-12-26 | same page |
| Instagram Reels (API publishing) | frame rate, video bitrate | 23-60 fps; 25 Mbps at most | 2026-12-26 | same page |
| Instagram (API publishing) | caption | 2,200 characters, 30 hashtags, 20 @ tags at most | 2026-12-26 | same page |

API publishing limits may differ from those of the app's own upload screen.

## Conventions, not platform limits

| Use | Working size |
|---|---|
| Wide 16:9 | 1920x1080 |
| Short vertical 9:16 | 1080x1920 |
| Square 1:1 | 1080x1080 |
| Thumbnail | 1280x720 |

Keep important text inside the middle 90 percent of the frame, or 80 percent where the player draws controls and captions over it.

## Advertising limits

Never apply these to organic posts, or the reverse.

| Platform | Field | Value | Checked | Source |
|---|---|---|---|---|
| TikTok in-feed ad | file | MP4 or MOV, up to 500 MB | 2026-12-24 | TikTok Ads Help, video ad specifications |
| TikTok in-feed ad | safe zone | varies with ratio and caption; use the downloadable overlay | 2026-12-24 | same page |

## Traps

- An upload minimum is not the recommended setting.
- Two loudness targets are two exports. Do not average them.
- Reframing wide to vertical by centre crop loses subjects and on-screen text. Look at the frames after.
- Bottom captions disappear under platform controls.
- Quote a value with its checked date.

## Unconfirmed

No value is given for organic TikTok length, size or caption, TikTok safe-zone pixels, or X video and post limits. For X, read the official X help page on posting videos.
