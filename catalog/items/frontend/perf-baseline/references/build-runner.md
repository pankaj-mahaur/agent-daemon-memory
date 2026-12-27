# Build runner

Read when: the target is build, test, type check, lint or image build time.

## Run

Time each command separately, 5 times. A cold series clears that tool's own output and cache folder before every run, after checking the path; leave installed dependencies alone. A rebuild series keeps the loop as it is.

```text
for i in 1 2 3 4 5; do
  # cold series only: clear the output and cache here, before the clock starts
  start=$(date +%s%N)
  npm run build >/dev/null || break
  echo "$(( ($(date +%s%N) - start) / 1000000 )) ms"
done
du -sk dist
```

Swap in the project's own commands and output folder. The nanosecond clock needs GNU date; on macOS use the `time` keyword instead.

## Read the numbers

- Report cold build and rebuild as separate metrics. The same goes for first and repeat test runs.
- A failed run is not a fast run: the loop stops on it.
- For bundles, record compressed size of the shipped scripts, not only the folder total.
