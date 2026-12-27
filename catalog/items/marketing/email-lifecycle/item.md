---
name: email-lifecycle
description: "Use when new accounts, quiet trial users or former customers need follow-up emails: welcome, onboarding or win-back series with triggers, delays and exits, ready for your tool; it sends nothing."
argument-hint: "[sequence type] [trigger] [goal]"
---
# Email lifecycle sequence

Ready-to-load copy with the rules that stop it at the right moment. It writes; you load and send.

## When to use

- A welcome, nurture, onboarding, re-engagement or win-back series is missing or weak.

## Not for

- Cold outreach or a single newsletter.
- Messages shown or sent during cancelling, and failed-payment mail. Win-back after a completed cancel belongs here.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | one sequence |
| scope | email |
| roles | none |
| gate | plan, review, per-action |
| isolation | none |

1. Read positioning notes and existing emails. Ask only what is missing: type, who enters and on what trigger, what they know, the one goal, other mail they get, consent basis, current results.
2. Confirm the product can do each thing the emails will promise.
3. Set trigger, entry conditions, suppression against other sequences, and exits before any copy. Exit on goal reached (bought, activated), unsubscribe, bounce and complaint.
4. Pick count and timing, then fit them to the sales cycle.

| File | Read when: |
|---|---|
| references/sequence-shapes.md | choosing the count, order and gaps |

5. Agree the outline with the user: per email one job, send delay, segment.
6. For each email write: purpose, send rule, condition, a couple of subject options, preview text, body, one button naming action and result with its destination, exit, unsubscribe line. A subject says what is inside and the preview adds to it; see how both get cut off in a phone inbox.
7. Make each email worth opening even for someone who never clicks: give the useful thing, then ask. Write as one person to another, only as long as the job needs, in paragraphs that scan on a phone. Every merge field has a fallback. Proof, offers and deadlines only if real; no guilt.
8. Add a send checklist: sender authentication (SPF, DKIM, DMARC), one-click unsubscribe, sender identity and postal address where law asks, consent, removal of dead addresses, and a check of current mailbox-provider rules and local law.
9. Add a metrics plan: privacy proxies make opens unreliable, so judge by clicks and goal conversion, watch unsubscribes and complaints, and test one thing at a time, subjects first. Quote no benchmark as fact.
10. Hand over an overview (name, trigger, goal, count, timing, exits) and the emails.

## Stops

- No consent basis for marketing mail: say so before writing promotional copy.
- A promise the product cannot keep: change the email, not the facts.
- You are asked to send or schedule: hand over the text.

## Done means

- Every email has a job, a delay, a condition and an exit; the sequence has a goal exit.
- Offer any lesson about this audience at wrap-up.

## Failure modes

- Mail that keeps firing after the person bought or left.
- Two sequences hitting one person the same day.
- Re-engaging for ever instead of letting go.
