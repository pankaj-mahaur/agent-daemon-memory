# Status triage

Read when: an error or crash loop shows up after a deploy or restart.

## Read-only first

Look at process or unit status, recent logs without streaming, proxy status, a local request to the health route on the app port, then the public status code. An empty log may mean you cannot read it.

```text
pm2 status
pm2 logs APP --nostream --lines 50
systemctl status UNIT --no-pager
journalctl -u UNIT -n 50 --no-pager
systemctl status nginx --no-pager
curl -sS -i --max-time 10 localhost:PORT/HEALTH_PATH
curl -sS -o /dev/null --max-time 10 -w "%{http_code}" --proto-default https DOMAIN/HEALTH_PATH
```

## By symptom

CDN codes below are Cloudflare's.

| Symptom | Likely cause | Next |
|---|---|---|
| 502 | App down, still booting, crash-looping, or wrong port in the proxy | Local request, then logs; roll back a bad release |
| 504 | App reached but too slow or stuck: slow request, blocked process or slow dependency | Check the slow route, its dependencies and the proxy timeout |
| 521 or 522 | Proxy not running, firewall, or DNS record pointing elsewhere | Check the proxy, the firewall and the record |
| 525 | TLS handshake with origin failed | Compare server blocks, check the certificate is served |
| 526 | Origin certificate expired, wrong name or untrusted in strict mode | Check the certificate |
| 404 on a new API route only | Proxy location allow list lacks it | Add the location, test, reload |
| 503 from one feature | A config value is missing | The log line names it |
| CI red only at the audit step | New advisory on an indirect dependency | Pin the patched version |
| Fetch says permission denied | Deploy key removed, ssh config changed, or a parent folder closed to the account | Check each |
| Git reports dubious ownership | Another account owns the clone | Switch to that account |
| Lockfile or config mismatch on install | A different package manager version ran | Use the pinned one |

## Crash-loop order

1. Restart count and state.
2. The app's error log, before blaming proxy or CDN.
3. Node upgraded: a native module was built for another module version. Rebuild it in the app folder, then restart.
4. A migration fails on every boot, such as a column left by a half-applied run. Inspect the schema and repair it with approval.
5. Missing or wrong env value.
6. Port already in use.
