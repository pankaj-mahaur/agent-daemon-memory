---
name: crypto-misuse-checklist
description: "Use when code hashes, signs, encrypts, stores passwords or checks tokens, or a hash does not match another system. Lists calls that run without error yet are weak or silently wrong."
---
# Crypto misuse checklist

Read when: code hashes, signs, encrypts, compares secrets or issues tokens.

Test against a published vector or the other system's output. Code compared with itself proves nothing. Break a check on purpose only on a copy.

## 1. Look-alike hash

Ethereum-style systems use the original Keccak-256. The standardised SHA3-256 pads differently, so a runtime's built-in `sha3-256` returns a different, valid-looking value.

- Fail: built-in sha3-256 for function selectors, event topics, typed-data hashes, storage slots or addresses.
- Pass: an explicit Keccak function: `keccak256` from ethers or viem, `keccak256` on chain, a Keccak library in Python (not `hashlib.sha3_256`).
- Test, hash of the empty input:

| Algorithm | Digest |
|---|---|
| Keccak-256 | `c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470` |
| SHA3-256 | `a7ffc6f8bf1ed76651c14756a061d662f580ff4de43b49fa82d80a4b80f8434a` |

- Find: search for every place a sha3 hash object is created.
- Also check input encoding: a hex string and its bytes hash differently, as do packed and padded encodings.

## 2. Password storage

- Fail: MD5, SHA-1 or SHA-256, salted or not.
- Pass: a slow salted password hash. Minimums from the OWASP password storage cheat sheet, checked 2026-12-24 (re-check there):

| Hash | Minimum |
|---|---|
| Argon2id | 19 MiB memory, 2 iterations, parallelism 1 |
| scrypt | N=2^17, r=8, p=1 |
| bcrypt (legacy) | work factor 10; input past 72 bytes is ignored, so limit length |
| PBKDF2-HMAC-SHA256 | 600,000 iterations |

- Put the strong hasher first in the framework's list and drop weak fallbacks. Plan rehash-on-login when you raise a cost.
- Test: the stored value names algorithm and cost; one password stored twice differs.

## 3. Randomness

- Fail: `Math.random`, Python `random`, time or counter based tokens.
- Pass: `crypto.randomBytes` or `crypto.getRandomValues`, Python `secrets`; at least 128 bits.
- Find: weak calls near words like token, reset, session, key.

## 4. Comparing MACs and tokens

- Fail: `==` on signatures, MACs or tokens.
- Pass: `crypto.timingSafeEqual` (throws on unequal lengths, so check length first) or `hmac.compare_digest`.
- Verify a webhook MAC over the raw request bytes, not re-serialised JSON.
- Test: a one-byte change is rejected.

## 5. Nonce and IV reuse

- Fail: a fixed or repeating nonce. One repeat under the same key in GCM or CTR leaks plaintext relations; in GCM it can also allow forgery.
- Pass: a fresh random 96-bit nonce, or a counter that survives restarts.
- Test: encrypting the same text twice gives different output.

## 6. Cipher modes

- Fail: ECB, or CBC with no MAC.
- Pass: authenticated encryption, AES-GCM or ChaCha20-Poly1305.
- Test: flip one ciphertext byte; decryption must fail.

## 7. Homemade constructions

- Fail: XOR "encryption", `hash(secret + message)`, your own padding.
- Pass: HMAC and the high-level calls of a vetted library.

## 8. JWT and session tokens

- Fail: decoding without verifying, trusting the header's algorithm, accepting `none`, letting a public key serve as an HMAC secret.
- Pass: a pinned algorithm list; check signature, expiry, audience and issuer.
- Test: expired, wrong audience, edited claim and unsigned tokens are all rejected.
- Browser sessions go in HttpOnly Secure cookies, not local storage.
- Keys carry an id and can rotate; reset tokens work once and expire.

## 9. Signature verification

- Fail: ignoring the boolean a verify call returns, or a wrong encoding that makes it quietly false.
- Test: a valid and a tampered signature give different results.

## 10. TLS

- Fail: certificate verification switched off, old protocol versions.
- Pass: TLS 1.2 or newer with default verification.

Confirm function names against the library version you have installed.
