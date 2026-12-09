// Gaps found by the memory/wrap-up security audit (item 5): invisible characters inside a secret, CLI flag forms, more provider
// shapes, placeholder exemptions that were substrings, and long hex/base64 values in NAME=value lines.

import { test } from "node:test";
import assert from "node:assert/strict";
import { findSecrets, redactSecrets } from "../src/security/secret-patterns.mjs";
import { neutralizeText } from "../src/digest/sanitize.mjs";
import { scrub, holdsSecret } from "../src/wrapup/scrub.mjs";

const caught = (t) => findSecrets(`note: ${t} end`).length > 0;
const GHP = ["ghp", "_", "0123456789abcdefghijklmnopqrstuvwxyzAB"].join("");

test("an invisible or format character inside a secret does not hide it", () => {
  for (const c of ["­", "​", "⁠", "⁪", "﻿", "ㅤ", "⠀", "͏", "ᅟ", "ᅠ", "ﾠ", "؜", "\u{e0041}"]) {
    const split = `${GHP.slice(0, 18)}${c}${GHP.slice(18)}`;
    const r = redactSecrets(`token ${split} end`);
    assert.equal(r.text, "token [redacted:github-token] end", `U+${c.codePointAt(0).toString(16)}`);
    assert.equal(holdsSecret(split), true);
    assert.equal(scrub(`see ${split}`).secrets.length, 1);
    assert.ok(!neutralizeText(`see ${split}`).includes("ghp_"), "neutralizeText");
  }
  // a secret that doesn't have them is cut the same way, and the text around it is untouched (incl. its own invisible characters)
  assert.equal(redactSecrets(`a​b ${GHP} c­d`).text, "a​b [redacted:github-token] c­d");
});

for (const [name, text] of [
  ["mysql -p<x>", "mysql -u root -pTr0ub4dor3x -h db"],
  ["mysqldump -p<x>", "mysqldump -uroot -pS3cretPass1 app > dump.sql"],
  ["mysql -p '<x>'", "mysql -u root -p 'Tr0ub4dor 3x' -h db"],
  ["sshpass -p '<x>'", "sshpass -p 'Tr0ub4dor3x' ssh host"],
  ["sshpass -p <x>", "sshpass -p Tr0ub4dor3x ssh host"],
  ["sshpass -p\"<x>\"", 'sshpass -p"Tr0ub4dor3x" ssh host'],
  ["curl -u user:pass", "curl -u admin:hunter2hunter2 https://x"],
  ["-u user:pass quoted", "curl -u 'admin:hunter2hunter2' https://x"],
  ["--user user:pass", "curl --user admin:hunter2hunter2 https://x"],
  ["--password <x>", "tool --password hunter2hunter2 run"],
  ["--password '<x>'", "tool --password 'hunter two 2' run"],
  ["--password=<x> (lowercase word)", "tool --password=correcthorse run"]
]) {
  test(`CLI flag form: ${name}`, () => {
    assert.ok(caught(text), text);
    const out = redactSecrets(text).text;
    assert.doesNotMatch(out, /Tr0ub4dor|hunter|correcthorse|S3cretPass1/, out);
  });
}

// Built from pieces at run time: no literal token shape sits in the repository (push protection would refuse it).
const cat = (...parts) => parts.join("");
const hex = "0123456789abcdef0123456789abcdef";
const PROVIDERS = [
  ["Twilio SK", cat("S", "K", hex)],
  ["Discord bot", cat("MTIzNDU2Nzg5MDEyMzQ1Njc4", ".", "GabcDE", ".", "abcdefghijklmnopqrstuvwxyz0123456789")],
  ["Telegram bot", cat("123456789", ":", "AA", "Eabcdefghijklmnopqrstuvwxyz0123456")],
  ["Shopify shpat", cat("shp", "at_", hex)],
  ["Shopify shpss", cat("shp", "ss_", hex)],
  ["Vercel", cat("ver", "cel_", "abcdefghijklmnopqrstuvwxyz0123456789")],
  ["Supabase", cat("sb", "p_", hex, "01234567")],
  ["Doppler", cat("dp", ".pt.", "abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGH")],
  ["Sentry", cat("sntr", "ys_", "eyJpYXQiOjE2ODg4ODg4ODh9_abcdefghijklmnopqrstuvwxyz0123456789")]
];
for (const [name, text] of PROVIDERS) {
  test(`provider shape: ${name}`, () => {
    const hits = findSecrets(`key ${text} here`);
    assert.ok(hits.some((h) => h.confidence === "high"), JSON.stringify(hits));
    assert.doesNotMatch(redactSecrets(`key ${text} here`).text, /abcdef0123|0123456789abcdef/);
  });
}

test("a placeholder is the whole value: a word inside a real value does not exempt it", () => {
  assert.ok(caught("API_KEY=sk_live_example_realvalue_9f8e7d6c5b4a"), "example inside");
  assert.ok(caught("PASSWORD=xxxHunter2Hunter2!"), "xxx at the start");
  assert.ok(caught("DB_PASSWORD=exampleHunter2Hunter2"), "example at the start");
  // the placeholder shapes that are still placeholders
  for (const t of ["API_KEY=example", "API_KEY=your_api_key_here", "API_KEY=xxxxxxxxxxxx", "API_KEY=xxxx-xxxx-xxxx", "API_KEY=<your key>", "API_KEY=${API_KEY}", "API_KEY=$API_KEY", "PASSWORD=changeme", "PASSWORD=********", "AWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE", "AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY"]) {
    assert.equal(caught(t), false, t);
  }
});

test("a long hex or base64 value in a NAME=value line is a secret whatever the name; hashes and ids are not", () => {
  assert.ok(caught("SESSION=abcdef0123456789abcdef0123456789"));
  assert.ok(caught("COOKIE_SIGNING=9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"));
  assert.ok(caught("SIGNING=Zm9vYmFyQmF6UXV4MTIzNDU2Nzg5MEFiQ2RFZkdoSWpLbE1uT3A="));
  for (const t of ["GIT_COMMIT=9f86d081884c7d659a2feaa0c55ad015a3bf4f1b", "IMAGE_DIGEST=9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08", "BUILD_SHA=9f86d081884c7d659a2feaa0c55ad015a3bf4f1b", "ZEROS=00000000000000000000000000000000", "NODE_PATH=/usr/lib/node_modules/some/long/path/that/goes/on", "COLOR=abcdef"]) {
    assert.equal(caught(t), false, t);
  }
});

// review round ------------------------------------------------------------------------------------------------

test("a word that looks like a placeholder does not exempt a real value", () => {
  for (const t of ["PASSWORD=Hunter2EXAMPLE", "PASSWORD=<S3cr3tPass>", "PASSWORD=<Hunter2Hunter2>", "API_KEY=yourS3cr3tKey9here", "PASSWORD=AKIAIOSFODNN7EXAMPLEx", "PASSWORD=EXAMPLEHunter2pass"]) {
    assert.ok(caught(t), t);
  }
  // the exact documented AWS examples, and lower-case or snake_case words in <...>, are placeholders
  for (const t of ["AWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE", "AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", "PASSWORD=<your password>", "PASSWORD=<api_key>", "TOKEN=<token-here>", "PASSWORD=<password>"]) {
    assert.equal(caught(t), false, t);
  }
});

test("the entropy rule leaves paths, git SHAs and empty-input hashes alone", () => {
  for (const t of [
    "BIN_DIR=/usr/local/lib/node_modules/SomePackage2/Dist/index.js",
    "SOCKET=./build/Cache/ab12CD34ef56GH78ij90KL12mn34OP56qr78.sock",
    "TARGET=~/Projects/AppV2/Build/Output2024/Release/app.exe",
    "TARGET=Users/Pankaj/projects/MyApp2/src/components/ThingFoo/Bar9",
    "HEAD=9f86d081884c7d659a2feaa0c55ad015a3bf4f1b",
    "EMPTY=da39a3ee5e6b4b0d3255bfef95601890afd80709",
    "EMPTY256=e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    "EMPTYMD5=d41d8cd98f00b204e9800998ecf8427e"
  ]) {
    assert.equal(caught(t), false, t);
  }
  // a 64-hex or base64 value that is no path is still a secret
  assert.ok(caught("COOKIE_SIGNING=9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"));
  assert.ok(caught("SIGNING=Zm9vYmFyQmF6UXV4MTIzNDU2Nzg5MEFiQ2RFZkdoSWpLbE1uT3A="));
});

test("-u user:group and --pass true are not secrets; curl -u user:pass and --pass <word> are", () => {
  for (const t of ["docker run -u www-data:www-data nginx", "docker exec -u root:root app sh", "podman run --user nobody:nogroup img", "tool --pass true", "tool --password false", "tool --pass=yes run"]) {
    assert.equal(caught(t), false, t);
  }
  for (const t of ["curl -u admin:hunter2hunter2 https://x", "curl -u admin:swordfish https://x", "wget --user admin --password swordfishsword", "docker run -u 1000:Hunter2pass nginx", "tool --pass swordfish1"]) {
    assert.ok(caught(t), t);
  }
});

test("a 40-hex value is a git SHA only under a commit or ref name; under a generic name it is a secret", () => {
  const H = "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b";
  for (const n of ["SESSION", "COOKIE", "SECRET", "TOKEN", "AUTH", "KEY", "API_KEY"]) assert.ok(caught(`${n}=${H}`), n);
  for (const n of ["GIT_SHA", "COMMIT", "BASE_COMMIT", "REV", "HEAD", "from", "TO", "BASE", "PREV_HASH", "baseSha", "REF_NAME"]) assert.ok(!caught(`${n}=${H}`), n);
});
