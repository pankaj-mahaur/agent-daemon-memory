---
name: "web3-security-pitfalls"
description: "Use when computing selectors, topics or hashes, converting token decimals, verifying a wallet signature or on-chain payment, or asking a user to sign. Lists silent traps, with check values."
---
# Web3 security pitfalls

For code that talks to Ethereum-style chains. Library names change between major versions: check the installed one's documentation.

## Hashing

Ethereum uses original Keccak-256. Standard SHA3-256 pads differently, gives other output, and nothing warns you. Node `createHash('sha3-256')` and Python `hashlib.sha3_256` are the standard one: wrong here.

- Use ethers (`keccak256`, `id`, `solidityPackedKeccak256`), viem (`keccak256`, `toBytes`), web3.js (`utils.keccak256`, `utils.soliditySha3`), Python `eth-hash` or pycryptodome's `Crypto.Hash.keccak`. Solidity `keccak256` is correct.
- Check against empty input: Keccak-256 is `c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470`. Output starting `a7ffc6f8` is SHA3.
- Search the code for `sha3` calls and check each one that touches chain data.
- Decide whether a value is text or hex data: hashing the characters of a hex string differs from hashing its bytes.
- A test comparing your helper with itself passes with the wrong hash. Compare with a published value.

## Selectors, topics, slots, addresses

- Selector: first 4 bytes of the hash of the canonical signature: name and types only, no spaces, parameter names or return type, `uint256` not `uint`, structs as a parenthesised type list. `transfer(address,uint256)` is `0xa9059cbb`. A stray space changes it without any error.
- Event topic 0: the full 32 bytes of the same form, without `indexed`. `Transfer(address,address,uint256)` starts `0xddf252ad`. Anonymous events have none. An indexed string, bytes or array appears only as its hash.
- Mapping slot, value-type key: hash of the key padded to 32 bytes followed by the 32-byte slot number. `string` and `bytes` keys are not padded.
- Packed encoding of two or more variable-length values can collide: never for signed or unique data.
- Address: hash the 64-byte uncompressed public key without its `04` byte, keep the last 20 bytes. Decompress a 33-byte key first.
- Merkle leaves: encode exactly as the verifier does; some libraries hash leaves twice.

## Token amounts

A chain holds amounts as integers in the token's smallest unit, and the number of decimal places differs between tokens. Assuming 18 for a 6-decimal token is wrong by a factor of 10 to the power 12, with no error.

- Read `decimals()` from the token contract on the right chain, or take it from your own checked token list. The function is optional in ERC-20: stop if you have no value.
- Convert with the library's parse and format units functions, passing those decimals. The native coin of Ethereum uses 18 (wei).
- Keep amounts as big integers. Floating point loses digits.
- Compare a payment in smallest units, and show the user the converted amount with the token's contract address.

## Wallet signatures

- Know which scheme was signed: prefixed personal message (the prefix includes the byte length) or EIP-712 typed data (domain: name, version, chain id, verifying contract). Use the matching verify function, then compare the recovered address with the expected one as bytes, not by letter case. Recovery succeeding proves nothing.
- Never trust an address sent beside a signature.
- Sign-in: server-issued random nonce, bound to domain and chain, with expiry, consumed atomically. EIP-4361 gives a message format. Without nonce, chain id and contract, a signature can be replayed.
- Contract wallets: ask the contract through EIP-1271 `isValidSignature`; success is `0x1626ba7e`.
- On chain, `ecrecover` returns the zero address on failure: reject it, reject high-s values (use a maintained library) and never use signature bytes as a unique id.

## Before asking a user to sign

- Check chain id, target against a known list, native value and the decoded call. Simulate where tooling allows. Refuse data you cannot decode.
- Token approvals (large or unlimited allowance, approval for a whole collection) move money. So do off-chain permit signatures: the signer sends no transaction.
- An EIP-7702 authorisation lets a contract's code act for the account; chain id 0 makes it valid on every chain. Refuse an unknown delegate.

## Accepting a payment

- On the server read the receipt: success status, right chain, recipient, token and amount.
- For tokens, read the transfer event emitted by the expected token contract, not only transaction fields.
- Wait for the confirmations you chose (depends on chain and value), then record chain id, transaction hash and log index (one transaction can hold several transfers) so a payment cannot be redeemed twice.
- Tie the payment to the order: a unique deposit address or an order reference in the call, or a sender address the buyer has proved by signature. A transaction hash alone does not show who paid.
- A balance check before sending prevents neither failure nor double spend.

## Secrets

- Private keys and seed phrases never go in code, logs, client bundles or repository history. One that did is compromised: move the funds and replace it.
