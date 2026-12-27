---
name: mobile-app-security-checklist
description: "Use when you ask if a phone app is secure enough to release: saved tokens, keys inside the app, sign-in, network traffic, permissions, tampering and privacy, by MASVS group."
---
# Mobile app security checklist

Check the release build of an app you own or may test, on a device or emulator, not only the source. The groups follow OWASP MASVS; it lists the exact controls. Mark each line pass, fail, not applicable (with why) or not checked.

The trap that costs most: trusting the app. Anyone holding the phone can read its package and change its traffic, so every rule that protects money or another user's data is enforced on the server.

## Storage

- Tokens and keys sit in the Android Keystore (or encrypted with a key from it) and the iOS Keychain, not in plain preferences, files or databases.
- Nothing sensitive goes to external or shared storage, which other apps may read.
- Release logs, crash reports and analytics events carry no tokens, passwords or personal data.
- Android backup: `android:allowBackup` defaults to true. Decide which files are excluded.
- Check the clipboard, keyboard cache and app-switcher screenshot for secret fields.

## Crypto

- No home-made algorithms; no MD5 or SHA-1 for security; no fixed IVs.
- No key or API secret in the package. Unpack the release build and search it: a secret shipped to phones is public.

## Authentication

- The server checks authorisation on every request. Change an object id in a captured request and confirm it is refused.
- Sessions expire, and logout revokes the token on the server.
- Biometric unlock releases a key or a server check, not just a local boolean.

## Network

- TLS everywhere. Android blocks cleartext by default only when targeting Android 9 (API 28) or later, and a network security config or manifest flag can switch it back on. On iOS, look for App Transport Security exceptions.
- No trust-all certificate handler or disabled host name check left from testing.
- Debug-only certificate authorities stay in `debug-overrides`.
- If you pin certificates, ship a backup pin and a plan for rotation.

## Platform

- Every exported activity, service, receiver and provider needs a reason; set `android:exported="false"` otherwise and protect the rest with permissions.
- Treat deep links and intent data as hostile input. A link must not trigger a payment, account change or web view load without checks.
- Web views: JavaScript off unless needed; a JavaScript bridge (`addJavascriptInterface`) only for pages you fully control; no untrusted URLs.
- Request the fewest permissions, and check that refusing each one does not break the app.

## Code

- The release build is not debuggable and carries no test menus, test accounts or staging addresses.
- Dependencies and SDKs are scanned for known flaws; unused ones removed.
- Avoid loading code at run time from outside the package; it runs with all the app's rights.
- There is a way to force users off a version with a serious flaw.

## Resilience

Only for apps where tampering has a real cost (payments, licences, games). Root or jailbreak detection, obfuscation and integrity checks slow an attacker; they never replace a server check.

## Privacy

- List what each SDK sends and where; the store privacy form must match it.
- Collect only what a feature needs, and make account and data deletion work end to end.

## Report

For each fail: group, what you did, what happened, who could abuse it, the fix. Keep "not checked" lines visible: they are not passes.
