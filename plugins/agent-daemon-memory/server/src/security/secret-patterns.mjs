// The one secret-pattern module. Memory capture redacts with it at every
// write, rendering redacts again at read time, and later parts (the record
// tools, the provider gateway) import it rather than keep their own list.
//
// Two confidence levels:
//   high    — a provider's documented key shape (sk-ant-…, ghp_…, AKIA…, a PEM
//             block). Safe to act on: the memory scan holds such rows back.
//   generic — a secret-looking value next to a secret-looking name
//             (DB_PASSWORD=…, "the password is …", user:pass@, Bearer …).
//             Redacted in text, never used to hide a whole row.
//
// Placeholders (<your key>, ${VAR}, $VAR, %VAR%, xxxx, ***, changeme,
// your…here, example, [redacted:…]), digits-only values and dotted
// identifiers (process.env.OPENAI_API_KEY) are never secrets.

const p = (kind, confidence, re, extra = {}) => Object.freeze({ kind, confidence, re, ...extra });

// An OpenAI-style body: a digit and an upper-case letter, or 40+ characters
// with no "-" word breaks. Keeps sk-learn-ensemble-classifier-v2 out.
const openaiBody = (m) => {
  const body = m[0].replace(/^sk-(?:proj-|svcacct-|admin-)?/, "");
  return (/\d/.test(body) && /[A-Z]/.test(body)) || (body.length >= 40 && !/-[a-z]+-/.test(body));
};

const SECRET_SEGMENTS = new Set(["KEY", "TOKEN", "SECRET", "PASSWORD", "PASSWD", "CREDENTIAL", "CREDENTIALS", "AUTH"]);
const NOT_SECRET_SUFFIX = /_(URL|URI|HOST|PATH|DIR|FILE|NAME|USER|TYPE|MODE|KIND|FORMAT|SCOPE|SCOPES|VERSION|LENGTH|TTL|EXPIRY)$/;

// A placeholder is the WHOLE value (or a clear placeholder shape), never a value that merely starts with or holds a placeholder-looking
// word: PASSWORD=xxxHunter2 and API_KEY=sk_live_example_9f8e7d are real secrets, and so are PASSWORD=Hunter2EXAMPLE and PASSWORD=<S3cr3tPass>.
// The vendors' documented example values, written out exactly (AWS's docs): nothing else counts as "an example key".
// (The second in two parts: GitHub's secret scanning takes the whole one for a real key and raises an alert.)
const DOCUMENTED_EXAMPLES = new Set(["AKIAIOSFODNN7EXAMPLE", "ASIA" + "IOSFODNN7EXAMPLE", "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY"]);
function isPlaceholder(v) {
  const s = v.replace(/^["']|["']$/g, "");
  return (
    // <your key>, <api_key>, <token-here>: a word or words in lower case or snake_case, no digits or capitals
    /^<[a-z]+(?:[ _-][a-z]+)*>$/.test(s) ||
    /^\$\{[^}]*\}$/.test(s) ||
    /^\$[A-Za-z_]\w*$/.test(s) ||
    /^%[A-Za-z_]\w*%$/.test(s) ||
    /^(?=[x.\-_ ]*x[x.\-_ ]*x[x.\-_ ]*x)[x.\-_ ]+$/i.test(s) ||
    /^\*{3,}$/.test(s) ||
    /^changeme$/i.test(s) ||
    /^your[-_ ]?[a-z_ -]{0,30}here$/i.test(s) ||
    // the word alone, or with the name of what it stands for: example, example-key, my_example_token, example_api_key_here
    /^(?:an?[-_ ]?|my[-_ ]?|your[-_ ]?|the[-_ ]?)?example(?:[-_ ]?(?:api|key|token|secret|password|value|here|string|only))*$/i.test(s) ||
    DOCUMENTED_EXAMPLES.has(s) ||
    /^\[redacted:[a-z-]+\]$/.test(s)
  );
}
const digitsOnly = (v) => /^\d+$/.test(v.replace(/^["']|["']$/g, ""));
const dottedIdentifier = (v) => /^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)+$/.test(v);

function entropy(s) {
  const counts = new Map();
  for (const c of s) counts.set(c, (counts.get(c) ?? 0) + 1);
  let h = 0;
  for (const n of counts.values()) {
    const q = n / s.length;
    h -= q * Math.log2(q);
  }
  return h;
}

// KEY after one of these names a data key, not a credential (PRIMARY_KEY=user_id).
const DATA_KEY_PREFIX = new Set(["PRIMARY", "SORT", "SORTING", "CACHE", "FOREIGN", "PARTITION", "ROUTING", "SHARD", "LOOKUP", "INDEX", "HASH", "MAP", "GROUP"]);

// A short value needs mixed case and a digit to look like a secret (AUTH=oauth2 isn't).
const secretLooking = (v) => (v.length >= 12 && (/\d/.test(v) || entropy(v) >= 3.5)) || (/[a-z]/.test(v) && /[A-Z]/.test(v) && /\d/.test(v));

// A run-together name ends in the secret word: PGPASSWORD, MYSQLPWD aside, GHTOKEN.
const GLUED_SECRET = /^[A-Z0-9]+(?:PASSWORD|PASSWD|SECRET|TOKEN)$/;
const isSecretSegment = (s) => SECRET_SEGMENTS.has(s) || GLUED_SECRET.test(s);

const envNameIsSecret = (raw) => {
  const name = raw.toUpperCase();
  if (name === "PWD" || name === "OLDPWD" || NOT_SECRET_SUFFIX.test(name)) return false;
  const segs = name.split("_");
  const hits = segs.map((s, i) => [s, i]).filter(([s]) => isSecretSegment(s));
  if (!hits.length) return false;
  return !hits.every(([s, i]) => s === "KEY" && i > 0 && DATA_KEY_PREFIX.has(segs[i - 1]));
};

// A password or secret name: any value of 6+ characters is the secret (a
// lowercase passphrase included). KEY/TOKEN/AUTH names also name ordinary
// values (TOKEN_TYPE, AUTH=oauth2), so those values must look secret.
const PASSWORD_SEGMENTS = new Set(["PASSWORD", "PASSWD", "SECRET", "CREDENTIAL", "CREDENTIALS"]);

const envAssignment = (m) => {
  const value = m[2].replace(/^["']|["']$/g, "");
  if (!envNameIsSecret(m[1]) || value.length < 6 || digitsOnly(value) || isPlaceholder(value)) return false;
  return m[1].toUpperCase().split("_").some((s) => PASSWORD_SEGMENTS.has(s) || /^[A-Z0-9]+(?:PASSWORD|PASSWD|SECRET)$/.test(s)) || secretLooking(value);
};

const keywordValue = (m) => {
  const v = m[2];
  return /[A-Za-z]/.test(v) && /\d/.test(v) && entropy(v) >= 3.3 && !isPlaceholder(v) && !dottedIdentifier(v);
};

// A long hex or base64 value in any NAME=value line is a key or a token whatever the name says (SESSION=…, STORE_ID=…), unless the name
// says it is a hash, a commit, a version or an id of something public.
const PLAIN_NAME = /(?:^|_)(?:SHA\d*|HASH|COMMIT|CHECKSUM|DIGEST|REV|REVISION|VERSION|ETAG|UUID|GUID|BUILD|PATH|URL|URI|HOST|DIR|FILE|ID|REF|SUM|MD5|INTEGRITY|TAG|BRANCH)$/i;
// Values that are not secrets however long and random they look: well-known empty-input hashes, a git SHA (40 hex), a path.
const KNOWN_HASHES = new Set(["d41d8cd98f00b204e9800998ecf8427e", "da39a3ee5e6b4b0d3255bfef95601890afd80709", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"]);
// A path: a root or relative prefix, a file extension at the end, or three or more segments of which two are plain words (users/projects/...).
const looksLikePath = (v) => {
  if (/^(?:~|\.{1,2})?\//.test(v) || /^[A-Za-z]:[\\/]/.test(v)) return true;
  if (!v.includes("/")) return false;
  if (/\.[A-Za-z0-9]{1,5}$/.test(v)) return true;
  const segs = v.split("/");
  return segs.length >= 3 && segs.filter((x) => /^[A-Za-z][A-Za-z._-]{2,}$/.test(x)).length >= 2;
};
// A 40-hex value is a git SHA only under a name that reads like a commit or a ref; under SESSION, COOKIE, SECRET, TOKEN, AUTH or KEY it is a secret.
const COMMIT_LIKE_NAME = /(?:^|[_-])(?:sha\d*|commit|rev|ref|head|base|from|to|hash)(?:$|[_-])/i;
const longOpaqueValue = (m) => {
  const v = m[2].replace(/^["']|["']$/g, "");
  if (PLAIN_NAME.test(m[1]) || isPlaceholder(v) || dottedIdentifier(v) || looksLikePath(v) || KNOWN_HASHES.has(v.toLowerCase())) return false;
  if (/^[0-9a-fA-F]{40}$/.test(v) && COMMIT_LIKE_NAME.test(m[1].replace(/([a-z])([A-Z])/g, "$1_$2"))) return false; // a git SHA, when the name says commit or ref
  if (/^[0-9a-fA-F]{32,}$/.test(v)) return entropy(v) >= 3 && !/^(.)\1+$/.test(v);
  return /^[A-Za-z0-9+/_-]{40,}={0,2}$/.test(v) && /[a-z]/.test(v) && /[A-Z]/.test(v) && /\d/.test(v) && entropy(v) >= 4;
};

// -u user:x is a user:group (docker run -u www-data:www-data, chown-style) when both sides are plain lowercase identifiers and the command
// isn't one that takes credentials with -u (curl, wget, http, psql, git...); there it is user:password whatever the password looks like.
const CREDENTIAL_COMMAND = /\b(?:curl|wget|https?|httpie|xh|aria2c|psql|git|svn|rsync|sftp|ftp|smbclient|mongo(?:sh)?|redis-cli)\b/i;
const userPassword = (m) => {
  const pass = m[1];
  if (isPlaceholder(pass) || /^\d+$/.test(pass)) return false;
  const lineStart = m.input.lastIndexOf("\n", m.index) + 1;
  if (CREDENTIAL_COMMAND.test(m.input.slice(lineStart, m.index))) return true;
  const user = /^(?:-u|--user|--proxy-user)(?:\s+|=)["']?([^\s:"'@]*)/.exec(m[0])?.[1] ?? "";
  return !(/^[a-z_][a-z0-9_-]*$/.test(pass) && /^[a-z_][a-z0-9_-]*$/.test(user));
};

const urlPassword = (m) => !isPlaceholder(m[2]);
const hasDigit = (m) => /\d/.test(m[1]);
const flagValue = (m) => !isPlaceholder(m[2]) && /\d/.test(m[2]) && /[A-Za-z]/.test(m[2]);

// A flag's value written three ways: 'single quoted', "double quoted" or bare (a bare value may not start with "-": the next flag).
function flagValuePatterns(kind, lead, min) {
  // A boolean after --pass / --password (--pass true) is a switch, not a password.
  const notPlaceholder = (m) => !isPlaceholder(m[1]) && !/^(?:true|false|yes|no|on|off|null|none|nil|y|n)$/i.test(m[1]);
  return [
    p(kind, "generic", new RegExp(`${lead}'([^'\\n]{${min},})'`, "dg"), { valueGroup: 1, test: notPlaceholder }),
    p(kind, "generic", new RegExp(`${lead}"([^"\\n]{${min},})"`, "dg"), { valueGroup: 1, test: notPlaceholder }),
    p(kind, "generic", new RegExp(`${lead}([^\\s"'-][^\\s"']{${min - 1},})`, "dg"), { valueGroup: 1, test: notPlaceholder })
  ];
}

/** Ordered: high-confidence kinds first, so an overlap keeps the specific kind. */
export const SECRET_PATTERNS = Object.freeze([
  p("anthropic-key", "high", /\bsk-ant-[A-Za-z0-9_-]{20,}/dg),
  p("openrouter-key", "high", /\bsk-or-v1-[A-Za-z0-9]{32,}/dg),
  p("openai-key", "high", /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/dg, { test: openaiBody }),
  p("github-token", "high", /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,})/dg),
  p("gitlab-token", "high", /\bglpat-[A-Za-z0-9_-]{20,}/dg),
  p("aws-access-key", "high", /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/dg),
  p("google-api-key", "high", /\bAIza[0-9A-Za-z_-]{35}(?![0-9A-Za-z_-])/dg),
  p("slack-token", "high", /\bxox[abprs]-[A-Za-z0-9-]{10,}/dg),
  p("stripe-key", "high", /\b[rs]k_(?:live|test)_[A-Za-z0-9]{16,}/dg),
  p("huggingface-token", "high", /\bhf_[A-Za-z0-9]{30,}/dg),
  p("npm-token", "high", /\bnpm_[A-Za-z0-9]{36}\b/dg),
  p("runpod-key", "high", /\brpa_[A-Za-z0-9]{40,}/dg),
  p("twilio-key", "high", /\bSK[0-9a-f]{32}\b/dg),
  p("discord-bot-token", "high", /\b[MNO][A-Za-z0-9_-]{23,27}\.[A-Za-z0-9_-]{6}\.[A-Za-z0-9_-]{27,40}(?![A-Za-z0-9_-])/dg),
  p("telegram-bot-token", "high", /\b\d{8,10}:AA[A-Za-z0-9_-]{33,}(?![A-Za-z0-9_-])/dg),
  p("shopify-token", "high", /\bshp(?:at|ss|ca|pa)_[a-fA-F0-9]{32}\b/dg),
  p("vercel-token", "high", /\b(?:vercel|vcp|vci|vca|vcr)_[A-Za-z0-9]{24,}(?![A-Za-z0-9_])/dg),
  p("supabase-token", "high", /\b(?:sbp_[a-f0-9]{40}|sb_secret_[A-Za-z0-9_-]{20,})(?![A-Za-z0-9_])/dg),
  p("doppler-token", "high", /\bdp\.(?:pt|st|sa|ct|scim|audit)\.[A-Za-z0-9]{40,}/dg),
  p("sentry-token", "high", /\bsntry[su]_[A-Za-z0-9+/=_-]{40,}/dg),
  p("jwt", "high", /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/dg),
  p("sendgrid-key", "high", /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/dg),
  p("pypi-token", "high", /\bpypi-[A-Za-z0-9_-]{50,}/dg),
  p("webhook-secret", "high", /\bwhsec_[A-Za-z0-9+/=]{24,}/dg),
  p("slack-webhook", "high", /https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/_-]{20,}/dg),
  p("npm-token", "high", /_authToken=([^\s"']{12,})/dg, { valueGroup: 1 }),
  p("azure-key", "high", /\b(?:AccountKey|SharedAccessKey)=([A-Za-z0-9+/]{20,}={0,2})/dg, { valueGroup: 1 }),
  // A PEM block; or, when the END line was cut off, the BEGIN line plus the
  // key-data lines after it (never the prose after a mere mention).
  p("private-key", "high", /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----[\s\S]*?-----END (?:[A-Z0-9]+ )*PRIVATE KEY-----/dg),
  p("private-key", "high", /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----[^\S\r\n]*\r?\n(?:[A-Za-z0-9+/]{12,}={0,2}[^\S\r\n]*(?:\r?\n|$))+/dg),
  p("url-credentials", "generic", /\b[a-z][a-z0-9+.-]{0,31}:\/\/([^\s:/@]{1,256}):([^\s@/]{1,256})@/dgi, { valueGroup: 2, test: urlPassword }),
  p("bearer-token", "generic", /\bBearer\s+([A-Za-z0-9._~+/=-]{16,})/dg, { valueGroup: 1, test: hasDigit }),
  p("basic-auth", "generic", /\bAuthorization:\s*Basic\s+([A-Za-z0-9+/]{12,}={0,2})/dgi, { valueGroup: 1 }),
  p("env-assignment", "generic", /\bsetx\s+([A-Za-z_][A-Za-z0-9_]*)\s+("[^"\n]*"|[^\s"']+)/dgi, { valueGroup: 2, test: envAssignment }),
  p("env-assignment", "generic", /(?<![\w.$%{-])(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=("[^"\n]*"|'[^'\n]*'|[^\s"'`]+)/dg, { valueGroup: 2, test: envAssignment }),
  p("high-entropy-env", "generic", /(?<![\w.$%{-])(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=("[^"\n]*"|'[^'\n]*'|[^\s"'`]+)/dg, { valueGroup: 2, test: longOpaqueValue }),
  // Command-line flags: mysql -pSECRET, sshpass -p 'SECRET', curl -u user:SECRET, --password SECRET (quoted or not).
  p("cli-password", "generic", /\b(?:mysql|mysqldump|mysqladmin|mysqlimport|mysqlcheck|mariadb|mariadb-dump)\b[^\n|;&]*?\s-p(?![\s=-])(["']?)([^\s"']{3,})\1/dg, { valueGroup: 2, test: (m) => !isPlaceholder(m[2]) }),
  ...flagValuePatterns("cli-password", String.raw`\b(?:mysql|mysqldump|mysqladmin|mysqlcheck|mariadb)\b[^\n|;&]*?\s-p\s+`, 3).slice(0, 2),
  ...flagValuePatterns("cli-password", String.raw`\bsshpass\b[^\n|;&]*?\s-p\s*`, 3),
  p("user-password", "generic", /(?<![\w-])(?:-u|--user|--proxy-user)(?:\s+|=)["']?[^\s:"'@]{1,64}:([^\s"']{4,})["']?/dg, { valueGroup: 1, test: userPassword }),
  ...flagValuePatterns("keyword-secret", String.raw`(?<![\w-])--(?:password|passwd|pass|pwd)(?:=|\s+)`, 4),
  // A secret-ish name ending an identifier (aws_secret_access_key, "api_key"),
  // an optional closing quote, a separator, an optional opening quote, a value.
  p("keyword-secret", "generic", /(?<![A-Za-z0-9])(api[_-]?key|access[_-]?key|secret[_-]?key|client[_-]?secret|secret|token|passw(?:or)?d|credentials?|private[_-]?key)["']?\s*(?::|=>|=|\bis\b|\bwas\b)\s*["']?([^\s"',;]{12,})/dgi, { valueGroup: 2, test: keywordValue }),
  p("keyword-secret", "generic", /(?<![\w-])--(password|passwd|token|api-key|secret|client-secret)(?:=|\s+)([^\s"']{6,})/dgi, { valueGroup: 2, test: flagValue }),
]);

const RANK = { generic: 0, high: 1 };

// Characters that render as nothing (or change nothing the reader sees) and so can be put inside a secret to split it: every Unicode
// format character (soft hyphen U+00AD, zero-width and bidi marks, U+2060-2064, U+206A-206F, the tag block...) and the blank-rendering
// letters. Redaction looks at the text without them; what it replaces is the span of the original, invisible characters inside included.
export const INVISIBLE_CHARS = /[\p{Cf}\u034f\u115f\u1160\u3164\u2800\uffa0]/gu;

/** → { text, at } the text without the invisible characters, and for each of its UTF-16 units the index it had in the original; null when it has none. */
function withoutInvisible(text) {
  INVISIBLE_CHARS.lastIndex = 0;
  if (!INVISIBLE_CHARS.test(text)) return null;
  let out = "";
  const at = [];
  let i = 0;
  for (const ch of text) {
    INVISIBLE_CHARS.lastIndex = 0;
    if (!INVISIBLE_CHARS.test(ch)) {
      out += ch;
      for (let k = 0; k < ch.length; k++) at.push(i + k);
    }
    i += ch.length;
  }
  at.push(text.length);
  return { text: out, at };
}

/**
 * @returns {{kind:string, confidence:"high"|"generic", start:number, end:number}[]} sorted, non-overlapping
 */
export function findSecrets(text, { minConfidence = "generic" } = {}) {
  if (typeof text !== "string" || text.length === 0) return [];
  const stripped = withoutInvisible(text);
  const hay = stripped ? stripped.text : text;
  const hits = [];
  for (const pat of SECRET_PATTERNS) {
    if (RANK[pat.confidence] < RANK[minConfidence]) continue;
    pat.re.lastIndex = 0;
    for (const m of hay.matchAll(pat.re)) {
      if (pat.test && !pat.test(m)) continue;
      const [start, end] = pat.valueGroup ? m.indices[pat.valueGroup] : m.indices[0];
      if (isPlaceholder(hay.slice(start, end))) continue;
      // Keep the first (higher-ranked) pattern on any overlap.
      if (hits.some((h) => start < h.end && end > h.start)) continue;
      hits.push({ kind: pat.kind, confidence: pat.confidence, start, end });
    }
  }
  if (stripped) {
    // Back to the original's indexes: from the first kept character of the span to just after its last one.
    for (const h of hits) {
      const s0 = stripped.at[h.start];
      const e0 = h.end > 0 ? stripped.at[h.end - 1] + 1 : stripped.at[h.end];
      h.start = s0;
      h.end = Math.max(e0, s0);
    }
  }
  return hits.sort((a, b) => a.start - b.start);
}

/**
 * Replace every secret value with "[redacted:<kind>]". Idempotent.
 * @returns {{text:any, kinds:string[]}}
 */
export function redactSecrets(text) {
  if (typeof text !== "string") return { text, kinds: [] };
  const hits = findSecrets(text);
  if (hits.length === 0) return { text, kinds: [] };
  let out = text;
  for (const h of [...hits].reverse()) out = out.slice(0, h.start) + `[redacted:${h.kind}]` + out.slice(h.end);
  return { text: out, kinds: [...new Set(hits.map((h) => h.kind))] };
}
