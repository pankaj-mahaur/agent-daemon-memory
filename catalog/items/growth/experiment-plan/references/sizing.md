# Sizing

Read when: computing the sample, traffic looks too small, or reading results.

## Sample per variant

Defaults: two-sided 95% confidence, 80% power. State that the lift is relative. Standard library only, changes nothing:

```python
from math import ceil, sqrt
from statistics import NormalDist

def per_variant(base, lift, variants=1, alpha=0.05, power=0.8):
    p2 = base * (1 + lift)
    mean = (base + p2) / 2
    za = NormalDist().inv_cdf(1 - alpha / variants / 2)
    zb = NormalDist().inv_cdf(power)
    top = za * sqrt(2 * mean * (1 - mean)) + zb * sqrt(base * (1 - base) + p2 * (1 - p2))
    return ceil((top / (p2 - base)) ** 2)

print(per_variant(0.05, 0.20))
```

`variants` counts the challengers against control. Mental check: 16 x p(1-p) / d squared, with d the absolute difference. Halving the lift needs about four times the sample. To read segments separately, size for the smallest.

## Duration

Days = sample x arms (control included) / (eligible visitors per day x share exposed). Run whole weeks, at least one; two buying cycles for business buyers; cover a payday or month turn if buying depends on it. Past four to eight weeks, novelty, outside events and lost cookies spoil the result.

## Too long

Look only for larger effects, drop variants, test a busier step earlier in the funnel, pool similar pages, accept lower confidence and write it down, decide from interviews and recordings, or compare before and after and say it cannot separate the change from season or traffic mix.

## Readout

First the split: visitors per arm against the planned shares. A p below 0.01 means assignment or tracking is broken: find the cause and give no verdict.

```python
from math import erfc, exp, gamma, sqrt
from statistics import NormalDist

def split_p(counts, shares):
    n, df = sum(counts), len(counts) - 1
    x = sum((c - n * s) ** 2 / (n * s) for c, s in zip(counts, shares))
    start = 2 - df % 2
    p = erfc(sqrt(x / 2)) if start == 1 else exp(-x / 2)
    for d in range(start, df, 2):
        p += (x / 2) ** (d / 2) * exp(-x / 2) / gamma(d / 2 + 1)
    return p

def interval(conv_a, n_a, conv_b, n_b, variants=1, alpha=0.05):
    a, b = conv_a / n_a, conv_b / n_b
    half = NormalDist().inv_cdf(1 - alpha / variants / 2) * sqrt(a * (1 - a) / n_a + b * (1 - b) / n_b)
    return b - a - half, b - a + half
```

Arm a is control; compare each challenger with it, passing the number of challengers. For rates only. The minimum effect is the baseline times the planned lift.

| Interval of the difference | Verdict |
|---|---|
| wholly above zero, observed difference at least the minimum effect | winner |
| wholly above zero, observed difference smaller | small win: real but below what you said matters; ship only if cheap to keep |
| wholly below zero | loser |
| includes zero | inconclusive |

A worsened guardrail blocks shipping whatever the interval says.
