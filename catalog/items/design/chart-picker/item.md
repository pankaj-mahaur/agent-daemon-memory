---
name: chart-picker
description: "Use when asking what to draw: compare values, a trend, shares, a pie with too many slices, drop-off between steps, spread or flow. Gives the pick, its limits and an accessible fallback."
---
# Chart picker

Name the question the reader must answer, then pick. If one number or a few exact values answer it, show the number or a table. Limits are rules of thumb.

## Trend over time

| Chart | Avoid when | Limit and fix |
|---|---|---|
| line | categories have no order | about 5 lines; more: small multiples, or grey all but the one that matters |
| stacked area | readers must compare upper layers, or values go negative | about 5 layers; group the rest |
| column | many periods | about 24 columns; switch to a line |

## Comparison

| Chart | Avoid when | Limit and fix |
|---|---|---|
| horizontal bar, sorted | the order is time | about 20 bars; show the top ones and "other" |
| grouped bar | more than 3 series | use small multiples |
| dot plot | the audience expects zero-based bars | good for close values, since the axis need not start at zero |

Bar length encodes the value, so a bar axis starts at zero.

## Part of a whole

| Chart | Avoid when | Limit and fix |
|---|---|---|
| single stacked bar | parts do not add to the total | about 5 parts |
| donut or pie | slices are close in size, or wholes are compared | about 5 slices |
| treemap | exact comparison matters, or values are negative | for many parts in a hierarchy |

## Distribution

| Chart | Avoid when | Limit and fix |
|---|---|---|
| histogram | fewer than about 30 values: plot the points | try several bin widths |
| box plot | readers do not know it, or there are two peaks | good for comparing many groups |
| strip or swarm | thousands of points | switch to a histogram or density |

## Relationship

| Chart | Avoid when | Limit and fix |
|---|---|---|
| scatter | one variable is a category | above about 1000 points use transparency or binned density |
| bubble | a third value must be read exactly | size by area, not radius |
| heatmap | exact values matter | label cells if there are few |

A correlation on screen is not a cause. Two y-axes can fake one: use two aligned charts.

## Flow

| Chart | Avoid when | Limit and fix |
|---|---|---|
| Sankey | there are loops, or many tiny links | about 15 nodes; merge small links |
| funnel | stages are not sequential subsets | 3 to 7 stages; label counts and rates |
| waterfall | parts do not sum from start to end | about 10 steps |

## Colour scale

| Values | Scale |
|---|---|
| categories | distinct hues, few of them |
| ordered | one hue, light to dark |
| around a midpoint | two hues meeting at a neutral |

A category keeps its colour across charts.

## Accessible fallback

- Colour is never the only signal: add direct labels, patterns, shapes or line styles.
- Lines, bars and slices need at least 3:1 contrast against what they touch, where the chart depends on telling them apart.
- Give a text alternative that states the finding, not "a bar chart".
- Offer the values as a table next to the chart or one click away. This is the fallback for Sankey, treemap and heatmap above all.
- Nothing essential lives only in a hover.

For laying the chart out on a slide, use <<item:slide-deck>>.
