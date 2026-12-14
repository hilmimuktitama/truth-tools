# Research: Lean 4 formal validation for Truth Tools

Status: research note, 2026-12-13. No code change. Not a decision record.

## Verdict

Lean 4 fits the **decision core** of Truth Tools. It does not fit the
normalizer. Use the AWS Cedar pattern: a small executable Lean model, a few
machine-checked theorems, and differential testing of the Lean executable
against the JavaScript engine on shared JSON inputs. The honest claim is "the
model has these proven properties, and the JavaScript agrees with the model on
N tested inputs". The claim is never "Truth Tools is verified".

## Where Lean fits

```text
             status artifact (JSON)
                     │
                     ▼
   ┌───────────────────────────────────────┐
   │ normalize.js  (~1,500 lines)          │  regex, Unicode, Date.parse,
   │ validation, bounds, field handling    │  UTF-16 slicing, String(number)
   │ → issues[], active claims, sources    │  ── poor fit: test, do not prove
   └───────────────────────────────────────┘
                     │  abstract boundary: issue severities,
                     │  active claim kinds, canonical conflict keys,
                     │  integer-ms ages, reported health
                     ▼
   ┌───────────────────────────────────────┐
   │ decision core (~150 lines)            │  finite enums, lists, Int
   │ determineArtifactQuality              │  ── good fit: model + prove
   │ determineHealthResolution             │
   │ findConflicts, freshness compare      │
   │ timelineDiff                          │
   └───────────────────────────────────────┘
                     │
                     ▼
   artifact_quality · program_health · health_consistency
```

## Decision table

| Item | Action | Evidence | Confidence |
| --- | --- | --- | --- |
| Decision core | Model in Lean 4 core (no Mathlib). Prove invariants. | Pure, about 150 lines, finite enums: `src/review.js:209-337`, `src/timeline-diff.js:1-62` | High |
| Normalizer | Do not model. Cover it with property-based tests in JS. | Regex, `Date.parse`, `toLowerCase`, UTF-16 `.slice`, `String(number)`: `src/normalize.js:375-456,1550-1579`, `src/review.js:430-433` | High |
| JS–Lean link | Differential testing: a `lake exe` oracle reads the same JSON as the JS engine. Compare verdicts. | Cedar ships only when model, proofs and DRT are current ([arXiv 2407.01688](https://arxiv.org/html/2407.01688v1)) | High |
| Cheaper first step | Add `fast-check` properties for the same invariants before Lean. | No property tests exist today. `scripts/eval.js` is a fixed-seed mutation sampler. | High |
| Wording | Claims stay inside `CONTRIBUTING.md:18-19` ("No claims of proof"). | See "Claims we can make" below. | High |
| Message drift | Fix or test `at_risk_health_without_supporting_claim`. | See "Defect found during research". | High |
| Toolchain | Not installed on this machine (`elan`, `lean`, `lake` absent). CI via `leanprover/lean-action`. | Local check; [lean-action](https://github.com/leanprover/lean-action) | High |

## Defect found during research

The research found one spec/message drift. A Lean specification would make
this class of drift a type error or a failed theorem.

- Input: reported health `at_risk`, no active blocker, risk or unknown claim.
- Code: `programHealth` resolves to `unknown` (`src/review.js:323-329`).
- ADR-0007 rule 3 agrees with the code: "all remaining cases are `unknown`".
- Issue message disagrees: "final health remains at_risk"
  (`src/review.js:308`).
- No test or evaluation case contains
  `at_risk_health_without_supporting_claim`.

Recommended fix: change the message to "final health is unknown" and add a
test. A second drift is lower priority: ADR-0007 says
`reported_program_health` is `null` when the assessment is "unusable", but the
code keeps any valid state even if the owner or rationale is missing
(`src/normalize.js:869-873`). Decide which one is the contract.

## Candidate theorems

All are about the Lean model, stated over the abstract boundary above.

| # | Property | Tested today |
| --- | --- | --- |
| T1 | `artifact_quality` is the maximum severity over issues, with any conflict counted as blocking. | Examples only |
| T2 | Monotonicity: adding an issue or conflict never improves `artifact_quality`. | No |
| T3 | Health floor: `program_health` is never better than `claim_health_floor`. | Examples only |
| T4 | `on_track` implies an active fact, no active blocker, risk or unknown, and reported `on_track`. | Examples only |
| T5 | Health depends only on the set of active claim kinds and the reported state. Permuting or duplicating claims does not change it. | No |
| T6 | Superseded and historical claims never change health or conflicts. | Examples only |
| T7 | Deprecations never change `artifact_quality`. | Example only |
| T8 | Freshness boundary: age equal to the policy limit is fresh; limit + 1 ms is stale (integer ms). | Example only |
| T9 | Exactly one `health_consistency` value per input, and it agrees with the issue it emits. | No |
| T10 | `timelineDiff` buckets partition the key sets; `diff(x, x)` is all unchanged. | Partly, by example |

T1–T9 range over finite enums, so `decide` and `simp` should close most goals
without heavy proof work. T5 and T10 need list lemmas from core or Batteries.

## What the Cedar pattern looks like here

```text
 fixtures + generator ──► JSON ──┬──► JS engine  (reviewTruth)  ──► verdicts ─┐
                                 │                                            ├─► compare
                                 └──► Lean oracle (lake exe)    ──► verdicts ─┘
                                        ▲
                                        └── theorems T1–T10 proven on this model
```

- Lean side: `inductive` enums with `deriving DecidableEq, Repr, ToJson,
  FromJson`. Lean's derived JSON encodes argument-free constructors as their
  name strings, which matches the JS enum strings
  ([Lean JSON reference](https://lean-lang.org/doc/reference/latest/Lean-as-a-Library/JSON/)).
- Boundary: the oracle consumes the **post-normalization** shape (issue
  severities, active claim kinds, canonical keys, ages in ms). The JS side
  needs a small export hook for that shape. This keeps Unicode, regex and
  date parsing out of the model.
- Generator: extend the seeded mulberry32 generator in `scripts/eval.js`, or
  use `fast-check` arbitraries. Cedar used type-directed generators plus a
  second generator for ill-typed inputs; the second one matters for error
  paths.
- CI: `leanprover/lean-action@v1` builds and caches `.lake`. Without Mathlib,
  builds should be fast (inference, not measured).
- Avoid `native_decide` in published proofs. It adds the compiler to the
  trusted base. Use kernel-checked `decide`.

## Reference points

- **Cedar (AWS):** 1,673 lines of Lean model, 5,714 lines of proofs, 15,693
  lines of Rust. Proofs found 4 validator bugs; differential and property
  tests found 21 more. DRT missed a non-termination bug that a proof found
  ([arXiv 2407.01688](https://arxiv.org/html/2407.01688v1)). A nightly run of
  about 100M differential tests is reported in the
  [ETAPS 2026 industry slides](https://leodemoura.github.io/static/etaps-industry-2026/)
  (vendor-reported).
- **Other Lean users:** SampCert (AWS Clean Rooms), Aeneas-based work at
  Google and Microsoft (self-reported in the same slides).
- **Lean version:** the newest stable seen was v4.36.0
  ([releases](https://github.com/leanprover/lean4/releases)); pin it in
  `lean-toolchain` when a spike starts.

## Alternatives

| Option | Fit for Truth Tools | Trade-off |
| --- | --- | --- |
| `fast-check` properties + reference model in JS | Best first step | No new toolchain. Proves nothing; finds counterexamples. |
| Lean 4 model + DRT | Best for machine-checked invariants | New toolchain and language. Model drift risk without DRT. |
| Dafny | Proofs and a JS target in one tool | Generated JS is hard to read. Cannot mix Dafny and hand-written JS sources automatically ([Dafny JS](https://dafny.org/dafny/DafnyRef/integration-js/IntegrationJS)). |
| TLA+, Alloy, Quint | Poor fit | Built for state machines and concurrency, not one pure function. |
| LemmaScript (TS → Lean/Dafny) | Not ready | Tech preview; conflicting version data. |

AI-assisted proving helps with proof repair, but published results show agents
produce Lean that type-checks yet states the wrong theorem. The reviewed
theorem statements are the real deliverable; treat AI-written specs as
untrusted.

## Claims we can make

`CONTRIBUTING.md:18-19` forbids claims that the tool proves facts. Allowed
wording after a Lean spike:

- "A Lean model of the decision rules is machine-checked for properties
  T1–T10."
- "The JavaScript engine agrees with the Lean model on N generated and M
  fixture inputs."
- State the trusted base: the Lean kernel, the JSON boundary, the
  normalization step (not modelled), and the theorem statements.

Not allowed: "formally verified", "proven correct", or any claim about the
truth of a status artifact.

## Suggested sequence

1. Fix the `at_risk` message drift and add its test. Small, independent.
2. Add `fast-check` properties T2, T3, T5, T6, T8 against the existing JS
   functions. This costs about a day and needs no new toolchain.
3. Lean spike in `formal/` (Lake project, core only): model the decision core,
   prove T1–T4 and T9, build a JSON oracle executable. Time-box it.
4. Wire differential testing: generator → JS and Lean oracle → compare. Run a
   small count in CI, a large count nightly.
5. Document the claims and trusted base in `docs/architecture.md`.

## Open questions

- Should the post-normalization boundary become a public contract, or stay an
  internal test hook?
- Is Lean acceptable as a second toolchain for contributors, given the
  Node-only setup today?
- Which drift wins for `reported_program_health` on incomplete assessments:
  ADR-0007 or the code?

## Not verified

- Cedar effort in person-days.
- Build times for a Mathlib-free Lake project.
- How much AI tooling shortens proofs for this kind of finite decision logic.
- The year on the Lean release page (inferred 2026).
- Test suite not run in this research (`node_modules` absent in the worktree).
