---
name: content-calendar
description: "Use when you want to plan which posts and articles go out on which day or week, and who is writing each, in one rolling table kept within the hours you really have."
---
# Content calendar

One table of what goes out, when, where, who owns it and how far along it is. If a calendar already exists, add to it instead of starting another.

## Fill in

- {period}: the weeks or month covered
- {channels}: where you publish
- {owner}: written into each new row unless someone else takes it
- {hours per week}: time really free for this, judged from your own past weeks

Rules:

- One row per piece per channel. The same idea on two channels is two rows, each written for its channel, never copied.
- A row without an owner or a state fails the check, so fill both in every row.
- If planned pieces need more than the hours, move rows to Later.
- Keep one to two weeks scheduled ahead, leave room for unplanned posts and spread dates out.
- Mark scheduled only after review.
- Review the queue weekly. A piece that stays useful can return in three to six months.

## Skeleton

```text
# Content calendar: {period}
Channels: {channels}
Default owner: {owner}
Hours per week: {hours per week}
Capacity: __ pieces planned x __ hours each = __ of {hours per week}

| Date | Channel | Piece | Owner | State |
|---|---|---|---|---|
|      |         |       | {owner} | idea |

States: idea > drafted > reviewed > scheduled > published

## Later
- idea, channel

## Retro (one per period)
Worked: __ / Did not: __ / One change: __
```
