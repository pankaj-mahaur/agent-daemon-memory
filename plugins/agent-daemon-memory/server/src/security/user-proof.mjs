// The proof the user-only gate (security/user-only.mjs) issues after the dialog code, kept apart from that module so the hook path can
// check one without loading the gate (its parent-chain probe and dialog code belong to the user-only CLI actions alone).
// Nothing but userOnlyConfirm issues one; a loosening writer takes no other.

const issued = new WeakSet();

/** Issue a proof (user-only.mjs only, after every refusal and the dialog code). */
export function issueProof() {
  const proof = Object.freeze({});
  issued.add(proof);
  return proof;
}

/** Is this a proof userOnlyConfirm issued (in this process)? */
export const isUserOnlyProof = (proof) => Boolean(proof && typeof proof === "object" && issued.has(proof));
