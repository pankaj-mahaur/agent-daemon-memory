---
name: evidence-pass
description: "Use when a folder of reports, design or planning docs or findings cites files, logs, tickets or transcripts: check the citations hold up and the quoted evidence exists. Read-only, with a verdict."
---

# Check citations across documents

For a batch of reports, research notes or audit documents written from a body of source material, often by several agents. The pass asks two things: is the set complete, and does the evidence it cites exist. It reads and reports; it edits nothing.

## When to use

A set of documents cites sources (files, transcripts, logs, tickets) and someone is about to act on it. For checking one claim about working software, or for labelling how you know something, this is the wrong tool.

## Set the floors first

Write these down before reading the set, so the results cannot shape them.

| Floor | Decide | A starting point |
|---|---|---|
| Expected files | the list of final documents and intermediate notes | from the plan, not from the folder |
| Minimum size | the size under which an intermediate note is likely empty or failed | 3 KB for long research notes |
| Citation breadth | distinct sources and distinct origins per document | 8 sources from 3 origins |
| Required headings | the sections every document must carry | the template the writers were given |

## Six coverage checks

| # | Check | Fails when |
|---|---|---|
| 1 | Every expected document is present | one is missing, or an unexpected one appears |
| 2 | Every intermediate note exists and passes the size floor | missing or tiny |
| 3 | Each document meets the citation floor | too few sources, or all from one place |
| 4 | Required headings are present | any heading is absent |
| 5 | Documents agree with each other and with earlier records | two state opposite things about one subject |
| 6 | Claims that something is new or missing are spot-checked against what exists | the thing already exists |

For check 5, compare the closing comparison sections first. If three documents independently say an older note is wrong, treat that as a strong case to retire the note, and report it for a person to decide. A difference in scope or measurement is not a contradiction; say which it is.

For check 6, sample at least five such claims and search the real files or catalogue, not a summary of them.

## Quote check

Test a fixed number of quotes per document, chosen by position or at random, never the ones that look safest.

1. Take the first double-quoted span of the citation. A bracketed gloss or translation right after it is the writer's own words: skip it.
2. Normalise case and whitespace in both the quote and the sources.
3. Search for the longest clean fragment, up to 60 characters.
4. The source corpus includes every file a document may cite, including earlier findings and saved notes, not only the raw material. A quote found only in a note an agent wrote must be traced back to a raw source before it counts.
5. Search each miss again by hand with a shorter fragment.

| Table of contents | Read when: |
|---|---|
| references/quote-check.md | you script the quote and secret scan |

## Sort the misses

A raw miss count is not a fabrication count. Put each miss in one class.

| Class | Meaning | Counts against the set |
|---|---|---|
| Gloss | a translation or explanation, not offered as a quote | no |
| Citation tail | names, dates or ids picked up with the quote | no |
| Author prose | connecting text between two quotes | no |
| Unfound | offered as a quote and found nowhere | yes |

If most misses fall in the first three, fix the extraction and run again.

## Secret scan

Scan the final documents and the intermediate notes for credential shapes: common API key prefixes, cloud access key ids, repository and chat tokens, private key headers. Redaction markers are expected and are not hits. Report a hit by file and line, never by value.

## Report

1. Verdict on the first line: pass, pass with warnings, or fail.
2. Table of checks with result and one-line evidence.
3. Counts: documents, quotes tested, unfound quotes, secret hits.
4. Misses by class, and the resolution of each one checked by hand.
5. Findings for a person: stale records, disagreements, duplicates.
6. What was sampled and what was not looked at.

Any unfound quote or real secret means fail. Warnings are for findings worth attention that are not defects in the set.

## Prove the checker

On a copy of the set, add one invented quote and one fake key in a known key shape. Run the proof testing every quote, not a sample. Both must be reported. A pass from a checker that never failed tells you nothing.

## Limits

A found quote shows the words exist, not that they support the sentence built on them. Read a few in context. The counts for breadth measure spread, not quality.
