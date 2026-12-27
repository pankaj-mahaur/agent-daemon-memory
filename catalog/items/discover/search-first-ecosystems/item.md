---
name: search-first-ecosystems
description: "Use when looking for an existing package in Node, Python, Go, Rust, Java, Ruby or PHP and judging whether it is maintained and safe to adopt."
---
# Search first, by ecosystem

Read when: a search for a ready-made library has reached a package registry.

## Signals to read before adopting

Rules of thumb, not standards:

| Signal | Look closer when |
|---|---|
| Last release | older than 12 months and issues are still arriving |
| Advisories | any open one affects the version you would install |
| Issues and pull requests | recent reports get no maintainer reply |
| Licence | missing, or unlike what your project can accept |
| Standing | marked deprecated, abandoned or yanked |

Ask the vulnerability database about any candidate. Send the package name, the ecosystem (`npm`, `PyPI`, `Go`, `crates.io`, `Maven`, `RubyGems`, `Packagist`) and ideally the version as a `POST` to `/v1/query` on the OSV API.

An empty answer also comes back for a misspelled name, so check the name on the registry first. For a GitHub project, OpenSSF Scorecard adds repository checks; its Maintained check looks at recent activity and project age.

```text
scorecard --repo=github.com/OWNER/REPO --show-details
```

It needs a GitHub token in the environment.

Each example below looks for one neutral need: parsing or handling dates. Confirm names copied from any search: look-alike packages exist.

## Node

Checked 2026-12-25. Registry: npm. Its search matches name, description, readme and keywords, and can sort by downloads, dependents or publish date. Deprecated packages are left out of results, and new ones can take up to two weeks to appear.

```text
npm search date parse
npm view NAME version license deprecated
npm view NAME time --json
```

In the second output, read the date of the latest version. `time.modified` is when the record last changed, not a release date.

## Python

Checked 2026-12-25. Registry: PyPI. Find names on the website, then read the JSON record at `/pypi/python-dateutil/json` on pypi.org. It lists releases, `yanked` flags and known vulnerabilities. The licence fields are whatever the uploader declared.

## Go

Checked 2026-12-25. Index: pkg.go.dev, searched on the website. Each module page shows whether it has a go.mod file, a redistributable licence, tagged versions and a stable version. Below v1 means experimental.

## Rust

Checked 2026-12-25. Registry: crates.io. `cargo search` is a text search with 10 results by default, 100 at most. It shows descriptions, not maintenance, so open the crate page next.

```text
cargo search --limit 20 date parse
```

## Java

Checked 2026-12-25. Registry: Maven Central. Use the search API on search.maven.org only to find group and artifact ids: its index can lag by a year or more. Read the latest release and its date from the artifact's `maven-metadata.xml` on repo1.maven.org (`release`, `lastUpdated`), or from its page on central.sonatype.com.

```text
/solrsearch/select?q=joda-time&rows=20&wt=json
/maven2/joda-time/joda-time/maven-metadata.xml
```

## Ruby

Checked 2026-12-25. Registry: RubyGems, API on rubygems.org. Search returns 30 gems per page. The gem record gives version date, licences, downloads and source links.

```text
/api/v1/search.json?query=date
/api/v1/gems/chronic.json
```

## PHP

Checked 2026-12-25. Registry: Packagist, API on packagist.org. The package record is cached for twelve hours. Query advisories by package name, and check whether the package is marked abandoned and which replacement it names.

```text
/search.json?q=date
/packages/nesbot/carbon.json
/api/security-advisories/?packages[]=nesbot/carbon
```

## Report

Name the candidate, its last release date, licence, advisories checked and the date you checked. "Nothing found" also names the queries tried.

## Sources

```print
https://docs.npmjs.com/searching-for-and-choosing-packages-to-download
https://docs.pypi.org/api/json/
https://google.github.io/osv.dev/
```
