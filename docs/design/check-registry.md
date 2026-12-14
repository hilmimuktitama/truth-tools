# Check registry and pipeline contract

Status: design contract for the spike (`spikes/lumen-feasibility`,
`spikes/ui-prototype`). Date: 2026-12-14.

## Why

The users of this tool know how software delivery works, but they do not read
the checker code. They must still see, in the dashboard, exactly how each
verification is set up: what it reads, which rule it applies, who can change
it, and how much to trust its result. They will also ask their own AI agents
to add checks. The design must make that safe: a new check must never be able
to make the dashboard say "cannot be true" without proof.

## Core idea: untrusted finders, trusted certificate kinds

```
 sources ──▶ model ──▶ rules ──▶ finders (checks) ──▶ certificate ──▶ independent checker ──▶ finding
                                     │                                     │
                                     └──▶ signal (no proof) ──▶ "Signals" list, never a contradiction
```

- A **finder** is a module that looks for problems. Anyone can add one,
  including an AI agent. A finder is not trusted.
- A finder that claims "this date cannot be true" must emit a certificate of a
  **known certificate kind**. The independent checker verifies it against the
  raw input files. Today there is one kind: `lower_bound_chain`. The planned
  Lean proof covers this kind.
- A new finder that emits a known kind gets the same trust as a core finder,
  because the checker, not the finder, decides.
- A finder with no certificate emits **signals** only. Signals are advisory
  (for example "export is 9 days old"). They are never shown as contradictions
  and never counted in the contradiction summary.
- Adding a **new certificate kind** changes the checker. That is a core change:
  it needs human review, its own checker tests, and a Lean target. Until then
  its findings show trust `extension_verified`, not `core_verified`.
- Fail closed: a finder that throws, or whose certificate the checker rejects,
  produces `check_failed` (finder output) or a failed pipeline node. It never
  produces "cannot be true". Other finders keep running.

## Trust tiers (shown on every node and finding)

| Tier | Meaning | Shown as |
| --- | --- | --- |
| `core_verified` | Certificate of a core kind, accepted by the independent checker | "Re-checked by independent checker" |
| `extension_verified` | Certificate of a non-core kind, accepted by that kind's own verifier | "Checked by an extension verifier (not core-reviewed)" |
| `signal` | No certificate | "Signal: worth a look, not a proof" |
| Lean status | Separate field on the certificate kind: `planned`, `in_progress`, `proven` | Trust ladder step 3 |

## Finder module contract

One file per finder under `src/checks/` (core) or `src/checks/extensions/`
(added later, for example by an AI agent). Each exports:

```js
export const manifest = {
  id: 'tracker_dates',                 // snake_case, unique
  title: 'Tracker due dates',          // short, plain English
  question: 'Can each tracker due date still be met?',
  how_it_decides: 'Builds the shortest chain of blocked dates, work and team rules ...',
  reads: ['tracker export (CSV)', 'team rules'],
  emits: 'lower_bound_chain',          // a certificate kind id, or 'signal'
  config_key: 'checks.date_contradiction', // where it is switched on/off
  params: { /* JSON Schema for checks.extensions.<id>.params, or null */ },
  added_by: 'core',                    // 'core' | 'extension'
  tests: ['test/verdicts.test.js'],
};
export function run(context) { /* returns { findings: [...] } or { signals: [...] } */ }
```

`context` gives the parsed dataset, the compiled config, the calendar, the
schedule helpers and `today`. A finder must not read files itself and must not
call the checker.

The registry (`src/checks/index.js`) lists core finders explicitly and loads
every module in `src/checks/extensions/`. A finder is enabled when its
`config_key` is true (core) or when `checks.extensions.<id>.enabled` is true
(extensions).

## Config additions (`truth.config.json`)

```json
"checks": {
  "date_contradiction": true,
  "deadline_claim": true,
  "cross_team": true,
  "min_miss_days": 1,
  "extensions": {
    "done_with_open_blocker": { "enabled": true, "params": {} },
    "stale_export": { "enabled": true, "params": { "max_age_days": 7 } }
  }
}
```

`checks.extensions` is optional. Unknown extension ids are rejected. Each
`params` object is validated against that finder's `manifest.params` schema.
The UI config module must round-trip this key unchanged.

## Report additions (`truth-report/v2`, backward compatible)

Every finding gains `check_id` (the finder id) and `trust` (tier).

`meta.lean` is `{ "status": "planned" | "in_progress" | "verified" | "failed", "theorem": "..." }`. The
dashboard reads `meta.lean.status`; when it is absent or unrecognised the dashboard shows "Lean: unknown" and never
claims a proof.

Each finding's `options.decide_now` is sorted by a fixed priority (unblock, shorten a rule, descope, re-estimate, waive a
rule last; ties keep generation order). `options.replan` keeps its order. The dashboard renders engine order as given.

New top-level `signals[]`:

```json
{ "id": "signal:done_with_open_blocker:LUM-141", "check_id": "done_with_open_blocker",
  "severity": "warn", "subject": { "item": "LUM-141" },
  "headline": "LUM-141 is done but still marked blocked until 2027-01-04",
  "evidence": [ { "source": "data/lumen-export.csv", "locator": "row LUM-141", "field": "blocked_until", "value": "2027-01-04" } ],
  "trust": "signal" }
```

New top-level `pipeline`:

```json
{
  "nodes": [
    { "id": "source.tracker_csv", "type": "source", "title": "Tracker export",
      "plain_english": "31 items read from data/lumen-export.csv",
      "defined_in": "src/data.js", "status": "ok", "stats": { "items": 31 } },
    { "id": "rule.R-QA", "type": "rule", "title": "QA handoff buffer", "plain_english": "...",
      "config": { "key": "rules[R-QA]", "params": { "days": 3 } }, "status": "ok",
      "stats": { "affected_edges": 4, "findings_using": 5 } },
    { "id": "check.tracker_dates", "type": "check", "title": "Tracker due dates",
      "question": "...", "how_it_decides": "...", "reads": ["..."], "emits": "lower_bound_chain",
      "trust": "core_verified", "added_by": "core",
      "config": { "key": "checks.date_contradiction", "enabled": true, "params": null, "params_schema": null },
      "defined_in": "src/checks/tracker-dates.js", "tests": ["test/verdicts.test.js"],
      "status": "ok", "error": null,
      "stats": { "findings": 22, "contradictions": 4, "below_threshold": 0, "check_failed": 0, "signals": 0 } },
    { "id": "cert.lower_bound_chain", "type": "certificate_kind", "title": "Lower-bound chain",
      "plain_english": "A chain of facts, rules and minimum work that ends after the committed date.",
      "verified_by": "verifier.independent_checker", "lean": "planned", "core": true },
    { "id": "verifier.independent_checker", "type": "verifier", "title": "Independent checker",
      "plain_english": "Re-reads the raw files with its own parser and re-checks every step.",
      "defined_in": "src/checker.js", "status": "ok",
      "stats": { "accepted": 25, "rejected": 0 } }
  ],
  "edges": [ { "from": "source.tracker_csv", "to": "check.tracker_dates" } ]
}
```

Node `type` is one of `source`, `rule`, `check`, `certificate_kind`,
`verifier`. Node `status` is `ok`, `failed` or `disabled`. A check node's
`config.params` holds the current values and `config.params_schema` holds the
manifest's JSON Schema (or `null`), so the dashboard can render an editor.

## Claim binding

The checker accepts a `lower_bound_chain` certificate only if the claim it
refutes (item, committed date, source) is one the checker re-derives itself
from the raw input files: status-report claims, tracker due dates and
cross-team claims. A finder, core or extension, cannot invent a claim. A new
claim source is a core change, like a new certificate kind.

## Threat model

The design defends against a buggy or over-eager AI agent, and against extension
code that interferes with the checker, the report or other checks. It does this
in six ways.

- Each extension runs in its own Node process, started with the Node permission
  model (`--permission`): no file writes, no child processes, no workers, no
  native addons, file reads only for the spike's `src/`, `node_modules/`,
  `package.json`, the config schema and the extension file, an empty
  environment, a 128 MB heap limit, a 10 second timeout and a result size
  limit. Its context is a frozen copy. A crash, an out-of-memory exit or a
  timeout fails only that check's node. Core finders get a frozen copy too, and
  run in the parent.
- The registry verifies every proof in the parent. It then rebuilds every
  displayed field (headline, chain, attribution, options, unknowns, subject,
  miss and earliest date) from the accepted proof with the core builders. A
  finder keeps only its finding id and the proof. Text on `check_failed` and
  `unknown` findings is fixed. The finder's own words are dropped.
- Every finding must match a claim the core derived from the raw files. The
  first finding for a claim wins (core finders run first). A later one becomes
  `check_failed`. A finding that matches no claim gets a synthetic name and
  never counts as an item checked.
- Extension text is cleaned when it is read (control characters, length caps)
  and escaped again in `report.md`. Each check may return at most 1,000
  findings and 1,000 signals. `manifest.params` must stay inside a small schema
  subset (no `pattern`, `$ref`, `format`, `$data` and similar), checked on
  plain data before anything compiles it.
- `check:validate` also runs each finder with today shifted by -30 and +30 days
  and with one mutated duration.
- The "no imports, no eval" check in `check:validate` is a best-effort lint, not
  a sandbox. The permission model is the real limit.

It does not defend against hostile code with certainty. The permission model is
young, and network access is not restricted in the spike. An extension is still
code you run: review it like any dependency.

## Spike deviations from the first draft of this contract

- Core finder ids are `deadline_claims`, `cross_team` and `tracker_dates`.
- `manifest.reads` uses a fixed vocabulary: `tracker export (CSV)`,
  `status report claims`, `team rules`. The pipeline draws edges from it.
- Findings without an accepted proof (unknown, `check_failed`) have trust `signal`.
- The finder context also carries `commitments`, `exportFile` (`path`,
  `modifiedAt`, read by the engine) and `helpers` (`dateFromDay`, `dayOffset`,
  `daysBetween`, `scopeOf`, `buildCertificate`, `buildWitness`, `evaluate`).
- Signal evidence uses the real CSV column name (`blocked_until_earliest`).
- Extension files import nothing, and `check:validate` enforces it.

## Adding a check (the AI-agent path)

1. `npm run check:new -- <id> [--signal]` scaffolds
   `src/checks/extensions/<id>.js` and `test/extensions/<id>.test.js`.
2. The agent fills in `manifest` and `run`, and writes tests.
3. `npm run check:validate` must pass. It checks: manifest fields and id;
   `emits` is a known certificate kind or `signal`; listed tests exist; the
   finder runs on the demo data without throwing; for certificate-emitting
   finders, every emitted certificate is accepted by the checker and a
   tampered copy (one chain step shortened) is rejected.
4. Enable it in `truth.config.json` under `checks.extensions`.
5. Run the demo. The new node appears in the dashboard pipeline view with its
   trust tier, config key and results.

`spikes/lumen-feasibility/AGENTS.md` gives these rules to AI agents, including
what they must not do: edit `src/checker.js` or certificate kinds without a
human reviewer, read files inside a finder, or emit findings without a
certificate.
