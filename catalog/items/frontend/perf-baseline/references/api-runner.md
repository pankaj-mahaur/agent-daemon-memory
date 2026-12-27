# API runner

Read when: the target is an HTTP route on a local or disposable server.

## Run

One warm-up, then 5 measured runs per route at a fixed concurrency. Add method, headers and body as the route needs; keep real tokens out of saved files.

Name the folder for the route and the series: `before`, then `after` once the change is in. Set `API_URL` to the full address of the route on that server. The block stops if it is empty or at the first failed run, and refuses a folder that already exists.

```text
(
  [ -n "$API_URL" ] || exit 1
  DIR=.perf-baselines/raw/items-before
  mkdir -p .perf-baselines/raw || exit 1
  mkdir "$DIR" || exit 1
  npx autocannon -c 10 -a 100 "$API_URL" || exit 1
  for i in 1 2 3 4 5; do
    npx autocannon -c 10 -a 1000 -j "$API_URL" > "$DIR/api-$i.json" || exit 1
  done
)
```

## Read the numbers

- From each file in that series folder take latency `p50`, `p97_5` and `p99`, requests total, `errors`, `timeouts` and `non2xx`. Also note the response size.
- autocannon reports no p95. Use its p97.5 on both sides, or use a tool that gives p95; never relabel one as the other.
- With only 100 requests, p99 is a single request. Use 1000 or more for tail figures.
- Any non-2xx or timeout: find out why before comparing latency.
