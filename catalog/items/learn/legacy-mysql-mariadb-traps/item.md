---
name: legacy-mysql-mariadb-traps
description: "Use when changing code or schema on an old MySQL or MariaDB database, or a write succeeded but the data is wrong. Nine traps, each with a probe and a fix."
---
# Legacy MySQL and MariaDB traps

Nine traps on an old database, most of them writes that "succeed" and leave wrong data.

## Old engine warning: read this first

Behaviour depends on the server version, each table's storage engine and the SQL mode of the session. The application's connection can run a different mode from your admin client, so read it through the application's own connection.

```text
SELECT VERSION(), @@SESSION.sql_mode;
SELECT table_name, engine, table_collation FROM information_schema.tables WHERE table_schema = DATABASE();
```

Run every write probe on a scratch copy, never on live data. The facts below follow the MySQL 8.4 manual (checked 2026-12); confirm each on your own version and on MariaDB with its probe.

## 1. A number written into an enum is a position

A number, or a quoted number that is not itself a listed value, is read as the index. In `ENUM('0','1','2')`, `2` stores `'1'`, `'2'` stores `'2'`, `'3'` stores `'2'`.

- Probe: on a scratch copy of the column, insert the number `2` and a quoted number that is not listed (`'3'` in the example), then select the values. The example stores `'1'` and `'2'`.
- Fix: check the value against the allowed words before the write.

## 2. The last insert id can belong to an earlier row

After an ignored insert, `LAST_INSERT_ID()` keeps the previous value, so child rows attach to the wrong parent. After a failed statement the manual calls it undefined.

- Probe: insert, repeat it with `INSERT IGNORE` so it hits the duplicate, select `LAST_INSERT_ID()`. Test your driver's own id call too.
- Fix: check the error and the affected row count before using the id.

## 3. latin1 columns cannot hold most scripts

Strict mode rejects the value with "Incorrect string value". Otherwise characters can be replaced by question marks and are gone.

- Probe: `SHOW FULL COLUMNS FROM t;` then write a non-Latin sample on the copy.
- Fix: convert to `utf8mb4` (the three-byte `utf8mb3` still cannot hold every character) and set the connection character set too. Back up and check index length limits first.
- Check the stored bytes before converting: select `HEX()` of a value with a known non-ASCII character. If a latin1 column already shows UTF-8 byte pairs (C3A9 for an accented e, not E9), do not convert it directly, which garbles the text. On a copy, change it to a binary type first, then to `utf8mb4`, and verify the values. Handle a column that mixes both encodings row by row.

## 4. Mixed collations in a join or subquery

Two columns with different Unicode collations give "Illegal mix of collations". A Unicode and a non-Unicode column are converted silently instead, which can stop an index being used.

- Probe: compare `collation_name` of both columns in `information_schema.columns`, then `EXPLAIN` the query.
- Fix: align the column definitions. `COLLATE` in the query is a stopgap that can cost the index.

## 5. Without strict mode, bad values are adjusted

Invalid or missing values are stored as something close, with only a warning. With `STRICT_TRANS_TABLES` alone, a non-transactional table still adjusts bad values in the second and later rows of a multi-row write.

- Probe: `SHOW WARNINGS;` right after a suspicious write, on the same connection.
- Fix: find the writers that depend on the adjustment, fix them, then turn strict mode on. Turning it on first breaks old writes in production.

## 6. A new unique index turns silence into data loss

Writers that use `INSERT IGNORE` or swallow errors start dropping rows. `REPLACE` and `ON DUPLICATE KEY UPDATE` start overwriting them.

- Probe: search every writer of the table for those three forms and for unchecked results; count existing duplicates.
- Fix: make each writer handle the duplicate on purpose, then add the index. MariaDB and old MySQL releases (before 5.7.4) accept `ALTER IGNORE TABLE`; never use it to force the index, because it deletes duplicate rows and you do not choose which. Check your version against its manual.

## 7. A "unique" code that was never unique

Nothing enforced it. The collation may treat case or trailing spaces as equal while the application does not, or the reverse. A unique index also allows many `NULL` values in a nullable column.

- Probe: `SELECT code, COUNT(*) FROM t GROUP BY code HAVING COUNT(*) > 1;`
- Fix: have the data owner decide which rows stay. Until then, a lookup that finds two rows must fail, not take the first.

## 8. Application and database regex disagree

In Python, `$` also matches before a final newline, and `\d` matches non-ASCII digits in text strings. Other languages and database engines draw these lines differently.

- Probe: run the same edge strings (trailing newline, non-ASCII digit, empty) through both the application check and `REGEXP`.
- Fix: use a full-match call and explicit classes such as `[0-9]`, and share the test strings between both sides.

## 9. Hidden notices become saved blanks

A legacy application that suppresses notices and warnings turns a missing variable or a failed query into an empty value, then saves it.

- Probe: read the reporting level, log target and driver error mode from the running application, not from the command line.
- Fix: log all levels to a file, never to the page, and check every query result.

## Before you call it done

Each fix usually applies to sibling tables: list every column of the same shape and probe those as well. A new schema with strict mode, `utf8mb4` and constraints from day one needs little of this.
