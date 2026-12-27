# Page runner

Read when: the target is a web page.

## Run

Build for production, serve it, then run Lighthouse 5 times with the same flags. The default is a throttled mobile profile; add `--preset=desktop` only if both sides use it. It needs Chrome.

Set the label and target for each series: `before`, then `after` once the change is in. Set `PAGE_URL` to the address of the served page. The block stops if it is empty or at the first failed run, and refuses a folder that already exists.

```text
(
  [ -n "$PAGE_URL" ] || exit 1
  DIR=.perf-baselines/raw/home-before
  mkdir -p .perf-baselines/raw || exit 1
  mkdir "$DIR" || exit 1
  for i in 1 2 3 4 5; do
    npx lighthouse "$PAGE_URL" --only-categories=performance --output=json --output-path="$DIR/page-$i.json" || exit 1
  done
  node -e 'const fs=require("fs"),d=process.argv[1]+"/";for(const k of ["largest-contentful-paint","cumulative-layout-shift","total-blocking-time","first-contentful-paint","total-byte-weight"]){const v=[1,2,3,4,5].map(i=>JSON.parse(fs.readFileSync(d+"page-"+i+".json")).audits[k]?.numericValue).sort((a,b)=>a-b);console.log(k,"median",v[2],"min",v[0],"max",v[4])}' "$DIR"
)
```

## Read the numbers

Good values at the 75th percentile of real visits: LCP 2.5 s, INP 200 ms, CLS 0.1, FCP 1.8 s, TTFB 0.8 s (checked 2026-12-24; see web.dev for current ones).

- These are field targets. A lab run is a comparison tool, not proof of passing them.
- Lighthouse cannot measure INP, because nobody interacts. Total blocking time is the lab stand-in; take INP from field data.
- Also compare script, style and image transfer size, third-party weight and request count.
