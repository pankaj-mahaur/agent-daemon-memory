---
name: responsible-disclosure-playbook
description: "Use when you found a security bug in someone's system, or someone reported one to you. Gives stop rules, the contact order, the dates to record and common disclosure windows."
---
# Responsible disclosure

This is not legal advice; ask a qualified person when real data, contracts or a threat are involved.

## If you found it

1. Without permission to test, stop at what you have already seen. Do not open, copy, change or keep real user data. If you touched some by accident, stop, note it, tell whoever runs the system and delete your copies as they ask. No persistence, load tests or moving further to show impact.
2. Read the scope: the project's security policy file, `/.well-known/security.txt` on the site (RFC 9116; check its expiry field), and programme rules and exclusions.
3. Search public advisories and tickets for a duplicate.
4. Confirm only where testing is permitted, or on your own copy of the software, with the smallest harmless proof: a real boundary is crossed, the input is truly yours to control, the effect matters. Without permission, write down what you already saw, say it is unconfirmed and go to step 5.
5. Contact privately, in this order: the stated security contact or private reporting feature, the programme, then a neutral body such as a national CERT. Never a public issue. Encrypt if a key is published. With no channel, send a short note asking for one, without details.
6. Record the date of every message, the version tested and what you did.
7. Agree a publication date; the window counts from your first private report. No answer, or the date is near without a fix: send a dated reminder, then go to that neutral body if there is still no answer, and only then consider limited publication after notice. Publish no more than defenders need.
8. Ask for a CVE identifier through the vendor, the hosting platform or a numbering authority. Never make one up.

## If it was sent to you

1. Acknowledge within a few working days, then move to a private channel.
2. Reproduce, set severity and tell the reporter the plan and dates.
3. Fix, and prove it with a test that failed before.
4. Publish an advisory and credit the reporter if they want it.
5. Thank them even for a duplicate or invalid report, and say why. Do not threaten a good-faith reporter.
6. If real data was exposed, start your incident process and ask a qualified person about notification duties.

## Windows

These are common habits, not a standard (checked 2026-12-26). Published policies differ, and the programme's own rule wins.

| Situation | Starting point | Why |
|---|---|---|
| default | about 90 days | time to ship a fix; Project Zero uses 90, other bodies use less or more |
| exploited now | about 7 days | users are at risk already; Project Zero uses 7 |
| hardware or many downstream parties | longer, about 120 days to negotiate | fixes are slow to reach users; Zero Day Initiative allows any vendor 120 |

## Costly mistakes

- Probing further to be sure: this turns a report into an intrusion.
- Secrets or personal data inside the report.
- Posting publicly before contact.
- Silence after acknowledging.
- Promising a reward or legal protection you cannot give.
