// HELD-OUT writeTargets cases, written after the parser was final and NOT tuned on.
// Do not change src/verify/write-targets.mjs against this file; add dev cases instead.
// [command, expectedTargets[], expectUnknown]. unknown=true where a real write can't be named.
export const HOLDOUT = [
  ['echo done >| forced.txt', ['forced.txt'], false],
  ['cat a b > merged/all.txt 2> /dev/null', ['merged/all.txt'], false],
  ['git status --short > status.txt', ['status.txt'], false],
  ['mkdir -p build/out && touch build/out/.keep', ['build/out', 'build/out/.keep'], false],
  ['rm -r ./tmp/cache', ['tmp/cache'], false],
  ["sed -E -i 's/v1/v2/' package.json", ['package.json'], false],
  ['wget -O latest.tgz https://example.com/x.tgz', ['latest.tgz'], true],
  ['cd src; mv a.ts b.ts', ['src/b.ts', 'src/a.ts'], false],
  ['ln -s ../shared lib/shared', ['lib/shared'], false],
  ['printf "%s\\n" a b | tee -a list.txt > /dev/null', ['list.txt'], false],
  ['doas rm /var/log/app.log', ['/var/log/app.log'], true],
  ['python3 scripts/gen.py > out/gen.json', ['out/gen.json'], true],
  ['cp "$HOME/.npmrc" .', [], true],
  ['tsc --outDir lib', ['lib'], true],
  ['ls -la; pwd; whoami', [], false],
  ['grep -rn TODO src | wc -l', [], false],
  ['echo x > out/$(date +%s).log', [], true],
  ['shred -u secret.key', ['secret.key'], false],
  ['install -m 755 bin/tool /usr/local/bin/tool', ['/usr/local/bin/tool'], false],
  ['(cd docs && rm -f old.md); rm top.md', ['docs/old.md', 'top.md'], false],
  ['git checkout -- src/app.ts', [], true],
  ['xargs rm < files.txt', [], true],
];
