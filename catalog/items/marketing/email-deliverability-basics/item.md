---
name: email-deliverability-basics
description: "Use when bulk or app email lands in spam or bounces, or before a first large send. Gives the authentication records, Gmail thresholds, unsubscribe headers and warm-up steps."
---
# Email deliverability basics

Read when: mail lands in spam or bounces, or a domain is about to send in volume.

## Gmail's requirements

From Google's sender guidelines, checked 2026-12-25. Other providers set their own.

| Requirement | All senders | More than 5,000 a day to Gmail |
|---|---|---|
| SPF and DKIM | at least one | both |
| DMARC | not required | required; policy may be `none` |
| From domain aligned with SPF or DKIM domain | not required | required |
| Forward and reverse DNS (PTR), TLS, RFC 5322 format | required | required |
| Spam rate in Postmaster Tools | below 0.3% | below 0.3% |
| One-click unsubscribe on marketing mail | not required | required, plus a visible link in the body |

Aim under 0.1% spam rate. 0.3% is the ceiling, not the target: it is three complaints per thousand.

## Check authentication

1. Send a message to a mailbox you control and open the raw source.
2. Read `Authentication-Results`: you want `spf=pass`, `dkim=pass` and `dmarc=pass`.
3. Compare the From domain with `smtp.mailfrom` (SPF) and the DKIM signing domain: the `d=` tag of the `DKIM-Signature` header (shown as `header.d` or `header.i` in `Authentication-Results`, depending on the receiver). A pass on the sending service's own domain is not aligned, so DMARC fails although both say pass. Set up custom DKIM and return-path for your domain in that service.
4. Keep one SPF record per domain. Two records break it, and so do more than 10 DNS lookups.
5. Start DMARC at `p=none` with a report address, read the reports until every real sender passes, then tighten.

## One-click unsubscribe

RFC 8058. Both headers, covered by the DKIM signature:

```text
List-Unsubscribe: <HTTPS address ending in an opaque token>
List-Unsubscribe-Post: List-Unsubscribe=One-Click
```

- The URL is HTTPS and accepts a POST that unsubscribes with no login, cookie or confirmation page.
- A GET must not unsubscribe by itself: link scanners follow links.
- The token identifies the recipient and list and cannot be guessed.
- Test it with a POST whose body is `List-Unsubscribe=One-Click`.
- Remove the address within 48 hours of the request (Google sender FAQ).

## List hygiene

- Use confirmed opt-in for public signup forms. Never send to bought or scraped lists.
- Remove hard bounces after the first one. Suppress complaints immediately and keep the suppression list when changing tools.
- Stop mailing people with no engagement after a set window, for example 90 to 180 days, after one re-permission message. Opens are inflated by privacy proxies, so use clicks, replies, logins or purchases.
- Send marketing and receipts or password mail from separate subdomains, so a bad campaign does not block logins.

## Warm up a new domain or address

- Start with the most engaged recipients, a small batch each day.
- Raise volume gradually and keep a steady rhythm; avoid sudden spikes. Doubling every few days is a common rule of thumb, not a provider rule.
- On deferrals, bounces or a rising spam rate, cut back until errors stop, then climb again.

## When mail already goes to spam

Check in this order: authentication and alignment, spam rate and who was mailed, bounce codes, blocklists, then content. Rewriting the subject line first is the usual waste of a week.
