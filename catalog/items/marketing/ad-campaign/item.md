---
name: ad-campaign
description: "Use when paid ads need a plan (budget split, targeting, creative variants, test and stop-loss rules) or running ads must be improved from exported results. Writes documents; you launch and spend."
argument-hint: "[product or offer] [monthly budget] [performance export]"
---
# Ad campaign

Plan a paid campaign, or improve a running one, as documents you apply yourself. Nothing here logs into an ad account or spends money.

## When to use

- You want to know whether to run ads, how to split a budget, or how to structure a campaign.
- Cost per acquisition is high, click rate is low or ads are wearing out, and you can export the numbers.
- A campaign needs a new round of text variants.

## Not for

- Choosing among all marketing tactics. Use <<item:tactic-picker>>.
- A launch plan, landing page copy or unpaid social posts.
- Producing the images or videos. This writes the direction for each one.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | full |
| scope | one offer, one or two platforms |
| roles | none |
| gate | plan before launch; per-action for every spend change |
| isolation | none |

Pick the mode: new plan when nothing has run, iterate when there are results to read.

| File | Read when: |
|---|---|
| references/platforms.md | choosing a platform or writing ad text |
| references/sheets.md | writing the brief, the matrix, the rules, a review or the log |

### New plan

The percentages, windows and counts below are starting rules of thumb. Replace them with your own data or the platform's current guidance.

1. Read the product or marketing notes the project already has. Ask only for gaps: objective, value of one customer, target cost per acquisition (CPA) or return, monthly budget, offer and landing page, buyer and what they search for, past campaigns, whether conversion tracking works, limits (brand, legal, region, restricted categories such as housing, credit, jobs or politics).
2. Check the economics. Target CPA must be below what a customer is worth. Budget divided by the likely cost per conversion must give enough conversions to learn from. If it does not, keep one platform or say paid ads are too early.
3. Choose one or two platforms from the reference and say "weak fit" where it is one.
4. Set up tracking before any spend: the conversion event fires on a real test conversion, landing links are tagged, the page works on a phone and keeps the ad's promise.
5. Structure: a campaign per objective and audience or product, one targeting idea per ad group, a few ads in each. Pick one naming pattern that shows what each campaign is for and use it everywhere. Keep campaigns few so the budget is not thinned out.
6. Targeting. Search: group keywords by intent (brand, competitor, category, problem), set match types and a negative list. Social: lookalikes from your best customers by value. Retargeting: split by how close each visitor came to buying, follow the closest ones for the shortest time and more actively, and cap frequency. Exclude current customers, recent buyers and irrelevant visitors. Upload a customer list only where consent and privacy law allow it. For a restricted category, read the platform's policy first and drop any targeting it does not allow.
7. Budget: while you are still learning, put most of it on the safest campaigns (with no history, the highest intent, such as buying searches) and keep a smaller, fixed share for tests. Raise winners in modest steps and let results settle before the next one.
8. Creative matrix: 3 to 5 angles, each a different reason to click (pain, outcome, proof, comparison, curiosity, identity, real urgency, contrarian). Vary tone and structure inside an angle, not only synonyms. Add a visual direction. Video: hook in 0 to 3 seconds, problem, solution, call to action, 15 to 30 seconds, captions on.
9. Count characters for every line. Mark each over-length line and add a trimmed one.
10. Test plan: angle first, then hook or headline, visual, body, call to action. One variable per test. No verdict on an ad under about 1,000 impressions; conversion verdicts need far more.
11. Write stop-loss rules before launch: pause an ad or group after a set multiple of target CPA with no conversion, set daily and total caps and a decision date, and list what pauses everything (tracking broken, policy rejection, wrong page).
12. Bidding: start manual or capped; consider automated targets after roughly 50 conversions.
13. Hand over the plan. You approve it, then you or your ad manager build and launch it.
14. After launch, each week: fill the review sheet from the exported results, apply the stop-loss rules and name the next action. Go to Iterate from results when there is enough volume to judge.

### Iterate from results

1. Ask which metric decides (click rate, conversion rate, CPA or return) and check the volume is enough to judge.
2. List what winners share and what losers share: theme, structure, wording, length.
3. Write the next set: winning themes in fresh words, one extension of each, one or two new angles, none of the losing patterns. Then check lengths (step 9), set the test (step 10) and get the user's approval before anything goes live.
4. Look for an iteration log in the campaign notes; create one only if there is none. Add a row: round, date, top ads with numbers, pattern, what is being tested, angles retired.
5. Diagnose by symptom. High CPA: landing page first, then targeting, creative, relevance, bidding. Low click rate: angle, audience or fatigue. High cost per thousand: narrow audience, competition or low relevance.

## Stops

- Conversion tracking is untested or broken: fix it before any spend.
- The economics fail at step 2: say so and stop planning platforms.
- A request to change a live account or budget: describe the change; the user makes it.
- A claim, number or testimonial you cannot source: leave it out.

## Done means

- The brief, matrix with character counts, test and stop-loss rules and review sheet exist.
- Tracking has a recorded test conversion, or is listed as the open blocker.
- Every stop-loss rule has a number and a date.
- In iterate mode, the log has the new round.
- Lessons worth keeping (an angle that won or failed, and why) are offered at wrap-up.

## Failure modes

- Ad platforms tend to credit themselves with too much. Compare with your own analytics and total spend divided by total new customers.
- A large sudden budget change can restart the platform's learning and make the next week unreadable.
- Overlapping audiences bid against each other.
- A test is stopped on day one, or a losing ad is never stopped.
