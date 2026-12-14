// Certificate kinds the independent checker can verify. Adding a kind changes
// src/checker.js, so it needs human review, checker tests and a Lean target.
export const certificateKinds = {
  lower_bound_chain: {
    id: 'lower_bound_chain',
    title: 'Earliest-date math',
    plain_english: 'A chain of facts, rules and minimum work that ends after the committed date.',
    verified_by: 'verifier.independent_checker',
    lean: 'planned',
    core: true,
  },
};

export const KNOWN_EMITS = [...Object.keys(certificateKinds), 'signal'];

/** Trust tier of a finder's accepted results, decided by what the finder emits. */
export function trustFor(emits) {
  const kind = certificateKinds[emits];
  if (!kind) return 'signal';
  return kind.core ? 'core_verified' : 'extension_verified';
}
