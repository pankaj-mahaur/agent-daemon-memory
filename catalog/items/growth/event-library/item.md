---
name: event-library
description: "Use when you ask what to track or log in a website, app, signup, checkout or subscription, or event names are messy. A starting list of analytics events and properties to pick from."
---
# Analytics event library

Read when: you decide what to measure or list events to track, or tracking names have drifted apart.

This is a menu, not a target. Write the decision the data must answer and take only the events that serve it. For each event, write down the exact trigger moment, its properties and whether it fires in the browser or on the server. If a naming scheme already exists, keep it and translate these into it. Here names are object then action, past tense, lower case with underscores. Properties are in brackets.

## Pick by the thing that changes

An event records that something changed state. Name the things your product has, then take only the changes that would alter the decision.

### Do visitors show interest and sign up?

| Thing | Changes worth an event | Properties |
|---|---|---|
| Page or media | `link_followed`, `asset_downloaded`, `video_played`, `video_finished`, `read_depth_reached` | destination, placement, asset or video name, share read |
| Form or enquiry | `form_opened`, `form_sent`, `form_rejected`, `contact_requested`, `demo_booked`, `mailing_list_joined` | form name, error code, entry point |
| Account | `account_requested`, `account_created`, `setup_step_passed`, `setup_finished`, `setup_dismissed` | sign-in method, step name |

### Is the product used, and where does it fail?

| Thing | Changes worth an event | Properties |
|---|---|---|
| Feature and content | `first_result_reached`, `visit_started`, `capability_used`, `item_saved`, `item_removed`, `search_run`, `preference_changed` | capability, item type, result count |
| Trouble | `failure_shown`, `help_requested`, `rating_given` | error code, screen name, channel, score |

### Do shoppers buy, and does the money stay?

| Thing | Changes worth an event | Properties |
|---|---|---|
| Product on sale | `catalogue_browsed`, `catalogue_filtered`, `item_opened`, `review_posted` | category, score |
| Basket and order | `basket_item_added`, `basket_item_removed`, `basket_opened`, `discount_applied`, `checkout_opened`, `delivery_details_given`, `payment_submitted`, `payment_declined`, `order_paid` | amount, currency, order reference, decline code |
| Subscription | `price_list_seen`, `plan_chosen`, `trial_began`, `trial_closed`, `plan_changed`, `subscription_renewed`, `subscription_ended` | plan, billing period, old and new plan, end reason |
| Money returned | `refund_asked`, `refund_paid` | amount, currency |

### Does it spread inside a team?

| Thing | Changes worth an event | Properties |
|---|---|---|
| Team and links | `invite_sent`, `invite_accepted`, `member_removed`, `role_assigned`, `connection_added`, `connection_dropped` | role, service name |

## Properties on every event

An opaque user id, account id, plan, visit id, screen name and traffic source with its campaign fields. Events about a thing sold also carry its id, category, unit price and quantity.

## Funnels, in order

| Funnel | Steps |
|---|---|
| Setup | `account_requested`, `account_created`, `setup_finished`, `first_result_reached` |
| Subscription | `price_list_seen`, `plan_chosen`, `checkout_opened`, `payment_submitted`, `order_paid` |
| Shop | `item_opened`, `basket_item_added`, `basket_opened`, `checkout_opened`, `delivery_details_given`, `payment_submitted`, `order_paid` |

## Traps

- A past-tense name means success was confirmed, not that a button was clicked. Send money events from the server and deduplicate on the order reference.
- No email, name, phone, personal search text or raw error message in properties or URLs.
- Put variation in a property: one `link_followed` with a placement, not a name per button.
- Your analytics tool may reserve names, limit length and count, collect some events by itself, and power reports from its own recommended names. Check its documentation, use its name where a report depends on it, and note the mapping.
- Names are often case sensitive, so two spellings become two events.
- Before release, watch the tool's live or debug view: each event fires once with the right values. Consent may be needed before any tracking.
