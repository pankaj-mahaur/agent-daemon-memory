---
name: cancel-flow-patterns
description: "Use when designing what happens after the cancel button: screen order, exit survey reasons, which save offer fits each reason, and variants by customer type."
---
# Cancel flow patterns

Screens, survey reasons and save offers for a chosen cancellation. Failed payments are a different problem. Whatever path someone takes, they can always finish cancelling.

## Screen order

Check cancellation law where your customers are before you use this order: some places limit surveys or offers before confirmation. Where they do, move the survey and offer after the confirmed cancellation, or make them clearly optional if the law allows that.

1. Cancel action in account settings.
2. One survey question.
3. One offer matched to the answer. A fallback, if any, replaces it on the same screen only after it is declined.
4. Confirmation.
5. After-cancel page.

A self-service flow stays at two or three screens before it is done; the fallback adds no screen.

## Survey

Write the reasons from what leavers already tell you in support messages and reviews. Each reason should lead to a different next step; merge two that would get the same one. Keep the list short enough to read at a glance, let people pick one and add their own words, and offer a way to skip. Revisit the list when many answers land in free text or the product or price changes.

## Matching an offer to a reason

For each reason, ask what would have to change for staying to make sense, and offer only that.

| What would have to change | Signs in the answers | Possible offer |
|---|---|---|
| The price, for now or for good | budget, value for money | a smaller plan, or a price cut with a stated end |
| The timing | a project ended, a busy or quiet spell | a pause with a return date |
| The skill or the setup | never got going, hard to use | guided setup or a person to help |
| The product itself | a gap or a fault | a real workaround, or a route to support with a named owner |
| Nothing you can offer | the need is gone, a firm choice of another tool | no offer: confirm, and ask what decided it if they care to say |

## Offer limits

- Size any price cut from your margin, state how long it lasts and show the amount saved. If starting to cancel is the easiest way to a lower price, people who meant to stay will start it too, so compare the cut with what you sell openly.
- A pause keeps the data, has a fixed end and a cap on repeats. Send a reminder early enough to act before the next charge.
- A smaller plan says plainly what is lost.
- Do not repeat a discount the account already used.
- One offer, at most one fallback, no invented deadline.

## Screen rules

- A plainly worded continue-to-cancel control on every screen.
- Works on a phone.
- If the offer step errors, the cancellation still goes through. Test this by failing that call in a test environment.

## After cancel

Send an email that says when access ends, how long data is kept, how to export it and how to come back.

## Variants

| Customer | Change |
|---|---|
| Individual, self-service | fully automated and short |
| Team plan | only owner or admin cancels; say who loses access; offer large accounts a call and keep self-service |
| Free tier exists | offer the free plan first |
| Monthly | discount, pause or annual plan |
| Annual | pause the rest of the term, adjust at renewal, personal contact or prorated refund |
| New, never set up | help, not money |
| Long inactive | pause, or only learn why |

## Measure

Per reason: offer shown, offer accepted, and whether the kept customer still pays after 30 and 90 days. Someone who leaves within a month was not saved. Which offer wins for your product is something to test.

## Where it goes wrong

- Hiding or delaying cancel, requiring a call or meeting, stacked confirm screens, shaming words. These are dark patterns and in many places unlawful. Rules differ by country and change, so check current law where your customers are.
- A roadmap date that is not real.
- Marketing to leavers with their data without consent.
- Adopting another company's save rate as your target.
