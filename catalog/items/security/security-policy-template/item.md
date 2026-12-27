---
name: security-policy-template
description: "Use when people need a private way to report a security hole: SECURITY.md, security.txt or disclosure policy with supported versions, reply times and a safe-harbour blank."
---
# Security policy template

This is not legal advice. Have a qualified person check the safe-harbour and scope wording before you publish it.

The costly mistake is publishing a promise nobody keeps: a mailbox no one reads, or a response time no one can meet. Send a test report through the channel before the policy goes live.

Look for an existing policy first (`SECURITY.md` in the repository root, `docs/` or `.github/`, and `/.well-known/security.txt` on the site) and edit it instead of adding a second one.

## Fill in

- {project}: the software or service the policy covers
- {supported versions}: the release lines that still get security fixes; if only the newest does, say that
- {private channel}: a private form or a shared security mailbox, never the public issue tracker. On a public GitHub repository, turn on private vulnerability reporting and check that the report button shows
- {backup channel}: what to try if nothing comes back
- {ack days}: working days until a person confirms receipt; 3 is a common target
- {update days}: how often the reporter hears from you while the report is open
- {disclosure days}: how long you ask reporters to wait before publishing; 90 is a common choice
- {in scope}: the hosts, packages and apps that may be tested
- {out of scope}: what may not, including third-party services you use but do not run
- {safe harbour}: your own wording, reviewed, on whether you will take or recommend legal action over good-faith research, and what you do if a third party does
- {policy url}: the public address of the finished policy
- {expiry}: date and time when security.txt goes stale, under a year away, written like 2027-06-30T00:00:00Z

Delete a line you cannot honour. An unfilled safe-harbour blank is not a promise, so do not publish it empty.

## Skeleton

SECURITY.md:

```markdown
# Security policy for {project}

## Supported versions

Security fixes go to: {supported versions}.

## Report a vulnerability

Report privately through {private channel}. Do not open a public issue.
If you get no reply, try {backup channel}.

Include: affected version, steps to reproduce, impact, and whether it is
already public. Use test accounts and test data. Stop as soon as you reach
personal data, and do not keep a copy.
```

Then, in the same file:

```markdown
## What to expect

- Receipt confirmed within {ack days} working days.
- A status update every {update days} days until the report is closed.
- Please hold publication for {disclosure days} days, or until a fix is out
  if that is sooner. We agree any extension with you.

## Scope

In scope: {in scope}
Out of scope: {out of scope}
Never allowed: denial of service, spam, social engineering, physical attacks.

## Safe harbour

{safe harbour}
```

security.txt, served over HTTPS at `/.well-known/security.txt` as UTF-8 plain text:

```text
Contact: {private channel}
Expires: {expiry}
Policy: {policy url}
```

`Contact` takes an address form such as `mailto:` or `https:`. `Contact` and `Expires` are required, and `Expires` appears once. The file alone does not permit anyone to test; the policy it points to says what is allowed. Put a renewal reminder before the expiry date.
