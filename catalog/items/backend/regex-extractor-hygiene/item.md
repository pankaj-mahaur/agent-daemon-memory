---
name: regex-extractor-hygiene
description: "Use when phrase regexes pull sentences, rules or decisions out of free text and return fragments or false hits. Covers anchoring, bounds and calibration."
---
# Regex extractor hygiene

Read when: a pattern that mines prose for phrases returns mid-sentence fragments, or before shipping a new one.

## Anchor to a clause start

A bare keyword pattern fires wherever the words appear. A note on when a shop sign is lit, ending in "never on holidays", yields the "rule" `on holidays`. Require a clause start and a subject.

```text
loose:    /\b(always|never)\s+(.+)/i
anchored: /(?:^|[.!?]\s+|\n)\s*(?:[-*]\s+)?we (always|never)\s+((?:[^.!?\n]|[.!?](?!\s|$)){3,160}?)(?=[.!?](?:\s|$)|\n|$)/gi
```

- Start: beginning of text, after sentence punctuation plus space, or a new line with an optional list marker.
- Subject: `we always`, not `always`. For labels require the colon: `note:`, not `note`.
- Iterate with the global flag, or only the first hit is returned.
- Capture the polarity (group 1) as well as the clause (group 2), and store both. The clause alone turns `we never push to main` into the rule `push to main`, its opposite.

## Bound the capture

- Give it a minimum and a maximum length. `.+` takes the rest of the paragraph.
- End it with a lookahead for the clause end. A dot ends a clause only before a space, newline or end of text, so `v1.2` survives. Abbreviations such as `e.g.` still cut it; test for them.
- Say what stops the capture, not what it may hold. A class of word characters and spaces silently drops anything with a comma, hyphen or apostrophe.
- Avoid nested quantifiers such as `(\w+\s*)+`, which can hang on long input.
- Skip code blocks and quoted text before matching. They hold other people's words.

## Calibrate each rule

Measure every pattern on its own. Run it on real text, label its hits by hand (at least 30 where there are that many), and compute precision: correct hits divided by all hits.

## Route by precision

| Precision | Action |
|---|---|
| 0.8 and up | Apply automatically |
| 0.5 to under 0.8 | Queue for a person |
| 0.3 to under 0.5 | Log only, never show |
| Under 0.3 | Delete the pattern |

Apply automatically only to text from a trusted source: logs and transcripts can carry text written by others, whatever the precision.

A new pattern starts in the log-only band until measured. These cut points are starting values; tighten them when a wrong entry is expensive. Precision says nothing about misses, so also read a sample of text that should have matched.

## Keep every false hit as a test

Before tightening a pattern, save the sentence that fooled it as a test expecting no match, next to one that must still match. Without the second, a pattern that matches nothing passes.

When a rule can be positive or negative, assert both parts. `We never cache user tokens.` must give `never` and `cache user tokens`, not the clause alone.
