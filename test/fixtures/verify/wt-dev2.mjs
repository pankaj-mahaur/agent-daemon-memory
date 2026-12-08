// Spike-era held-out pairs (P0h); the fixes were made against these, so they are dev fixtures now.
export const DEV2 = [
 ['echo x>a', ['a'], false],
 ['echo x 1>a 2>>b', ['a', 'b'], false],
 ["printf '%s' x | sudo tee /etc/x", ['/etc/x'], true],
 ['cp -r src/ backup/', ['backup/'], false],
 ['{ echo a; echo b; } > grouped.txt', ['grouped.txt'], false],
 ['if true; then rm f; fi', ['f'], false],
 ['echo hi > "$(pwd)/x"', [], true],
 ['sed -i -e s/a/b/ -e s/c/d/ f1', ['f1'], false],
 ['mv -t dest a b', ['dest/a', 'dest/b', 'a', 'b'], false],
 ['cat <<< "x" > here.txt', ['here.txt'], false],
 ['true && cd build || exit; rm out', ['build/out'], false],
 ['rm -f "a b" c\\ d', ['a b', 'c d'], false],
 ['curl -o page.html https://x', ['page.html'], true],
 ['npm run build -- --outDir dist', ['dist'], true],
 ['sed -i "" s/a/b/ mac.txt', ['mac.txt'], false],
 ['echo x > /dev/null; echo y >&2', [], false],
];
