---
name: edge-and-cdn-gotchas
description: "Use when website changes are not showing after a deploy, Cloudflare or another CDN serves old files, or a domain has an SSL error or a route gives 404 only through the proxy."
---
# CDN cache and edge traps

Read when: the live site disagrees with what you deployed.

Rule: find out who answered, the edge or the origin, before you redeploy anything. A response from cache proves nothing about the deploy.

## Who answered

Read the cache status header (`cf-cache-status` on Cloudflare, often `x-cache` elsewhere) and `age`. `HIT`, `STALE`, `UPDATING` and `REVALIDATED` on Cloudflare mean the cached copy was served. Then ask the origin directly, keeping the real hostname so the certificate check still applies:

```text
curl -sI --resolve <host>:443:<origin ip> https://<host>/<path>
```

The same request without the `--resolve` option shows what the edge answers; compare the two.

An origin behind a CDN can fail this probe while healthy. An untrusted-issuer error is normal with a CDN-issued origin certificate: check its issuer and names, and use `-k` only for this read-only content probe. A timeout can mean the origin accepts only the CDN's addresses: run the probe on the origin server itself.

A unique query string also helps, unless the edge is set to ignore query strings.

## Still the old build

- Symptom: status 200, old content.
- Test: look for a version marker in the body, at the edge and at the origin.
- Fix: old at the origin means the build cache or a process that was not restarted. New at the origin means the edge: purge the changed URLs or prefix. Purging everything spikes origin load. No purge clears visitors' browser caches.

## Old images or fonts, new stylesheet

- Symptom: a swapped asset looks right locally, not live.
- Cause: renaming or versioning a stylesheet does not version what it names: `url()` images, font faces, image sets, preloads, inline styles, SVG references, paths built in script.
- Test: compare content length or a checksum of the asset at edge and origin. A cache hit with an `age` and different bytes settles it.
- Fix: give the file a new name. Count the references, change all of them and every page that names them, count again. Look for a second stylesheet with the same file name. Deploys that never delete leave the old file behind.

## TLS error on one hostname only

- Symptom: the edge shows a handshake error (525 on Cloudflare) while other hosts on the same server work.
- Cause: the origin ends the handshake, does not accept the hostname sent by SNI, or shares no protocol or cipher with the edge.
- Test: connect to the origin with that server name. In nginx, settings used during the handshake can come from the default block for the port, so compare TLS options across all blocks on 443.
- Fix: make the TLS options consistent and check the block's hostname.

## Certificate rejected by the edge

- Symptom: 526 on Cloudflare in strict mode.
- Test: read the origin certificate's expiry, names and issuer.
- Fix: install a valid one. Then run a renewal dry run and confirm the server reloads after renewal; renewed files do nothing until it does.

## New route gives 404 only through the proxy

- Cause: the proxy or edge forwards only listed paths.
- Test: request the route at the origin app.
- Fix: add it to the proxy or edge config, then check whether the 404 itself was cached and purge it.

## Old data shape after a release

- Cause: cached payloads in the previous format.
- Fix: purge only the affected key families.

## Probing mistakes

- Testing in a browser with its own cache.
- Calling an IP address without the server name, which gives misleading TLS results.
- Forgetting that error responses can be cached.
