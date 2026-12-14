# Operating manual for AI agents

You drive this tool. Humans read the dashboard (read-only) to see what is wrong, what changed, who changed it and why.
Contract: `docs/design/agent-interface.md` (config, CLI, changelog, `changes`) and `docs/design/check-registry.md` (checks).

Everything is a file. Run commands from this directory: `npm run truth -- <command>` or `node bin/truth.js <command>`.
Add `--json` for stable machine output. Add `--actor <name>` or set `TRUTH_ACTOR` (default `agent`).
Quote paths that contain `[ ]` in zsh, for example `'rules[R-QA].params.days'`.
Exit codes: 0 ok, 1 rejected (errors listed), 2 usage error.

| What | File |
| --- | --- |
| Calendar, rules, labels, checks, extensions | `truth.config.json` (schema: `truth.config.schema.json`, via `$schema`) |
| Added checks | `src/checks/extensions/<id>.js` |
| Inputs | `data/*` |
| Who changed what, and why | `truth.changelog.jsonl` (append-only; never edit it) |
| Results | `out/report.json`, `out/report.md`, `out/history/*.json` (last 20 runs) |

## 1. Inspect

```sh
npm run truth -- status                       # counts, failed checks, signals, changes since the last run
npm run truth -- explain C4-MOBILE-PAYMENTS   # chain, rules used (with their config paths), attribution, options
npm run truth -- config get                   # whole config; or: config get 'rules[R-QA].params.days'
npm run truth -- rules list
npm run truth -- checks list
npm run truth -- history --limit 10           # changelog, newest first
npm run truth -- schema                       # the config JSON Schema
```

## 2. Change config, rules and checks (always with a reason)

Every write needs `--reason "<why>"`. The CLI validates the whole config first. A rejected write changes nothing.
Path syntax: dot notation, `rules[<rule id>]`, `checks.extensions.<id>.params.<name>`.

```sh
npm run truth -- config set 'rules[R-QA].params.days' 2 --reason "QA team confirmed a 2-day handoff"
npm run truth -- config set checks.min_miss_days 2 --reason "ignore one-day misses"
npm run truth -- config unset checks.extensions.stale_export --reason "no longer needed"
npm run truth -- rules add '{"id":"R-SEC","template":"handoff_buffer","params":{"days":2,"into_types":["task"]}}' --reason "..."
npm run truth -- rules update R-QA '{"params":{"days":1}}' --reason "..."   # params merge key by key
npm run truth -- rules remove R-SEC --reason "..."
npm run truth -- checks disable cross_team --reason "..."                   # also: checks enable <id>
```

Values are JSON (`2`, `true`, `'"text"'`). Editing `truth.config.json` by hand also works, but the next `run` logs it as a
direct edit with no reason, and the dashboard flags it. Prefer the CLI. Unknown keys are rejected on purpose.

## 3. Run and read results

```sh
npm run truth -- run        # same as npm run demo: analyse, write out/report.json + out/report.md, snapshot to out/history
```

Read `out/report.json`: `summary`, `findings[]` (each has `check_id`, `trust`), `signals[]`, `pipeline` (every check, rule
and source with status and stats) and `changes` (config, inputs and verdicts versus the previous run; `reason: null`
means changed without a reason). Verdicts: `contradiction`, `below_threshold`, `no_contradiction_found`, `unknown`,
`check_failed`, `absent`. `meta.lean.status` is the Lean proof status: `planned` | `in_progress` | `verified` | `failed`
(today `planned`); a consumer that finds no value must show it as unknown, never as verified.
Each finding's `options.decide_now` is sorted by a fixed priority (`src/options.js`): unblock, shorten a rule, descope,
re-estimate, and waive a rule last, so a waive is never first while another option exists. `options.replan` keeps its order.
After a change, run, then report which verdicts moved (`changes.verdicts`) and why.

## 4. Add a check

1. `npm run truth -- checks new <id>` (or `--signal` for advice only). It creates `src/checks/extensions/<id>.js` and
   `test/extensions/<id>.test.js`. `<id>` is snake_case.
2. Fill in `manifest` and `run(context)`. Write real tests.
3. `npm run truth -- checks enable <id> --reason "..."`.
4. `npm run truth -- checks validate`, then `npm test`, then `npm run truth -- run`. All must pass. The new node must appear
   under `pipeline` in `out/report.json`.

A check may use only the `context` object: `items`, `byId`, `claims`, `commitments`, `calendar`, `today`, `schedule`,
`params`, `exportFile` (`path`, `modifiedAt`) and `helpers` (`dateFromDay`, `dayOffset`, `daysBetween`, `scopeOf`,
`buildCertificate`, `buildWitness`, `evaluate`). The context is a frozen copy. Return plain data. Extension files import
nothing (`checks validate` lints for `import`, `require`, `getBuiltinModule`, `eval`, `new Function`: best effort, not a
sandbox). `manifest.reads` may only list `tracker export (CSV)`, `status report claims`, `team rules`.

### Trust tiers

| Tier | When | Shown as |
| --- | --- | --- |
| `core_verified` | `lower_bound_chain` certificate accepted by the independent checker | Re-checked by independent checker |
| `extension_verified` | A non-core certificate kind with its own verifier (none today) | Checked by an extension verifier (not core-reviewed) |
| `signal` | No certificate | Signal: worth a look, not a proof |

- `emits: 'signal'` checks return `{ signals: [...] }`. Signals never count as contradictions.
- A check that says a date "cannot be true" must return a finding with a `lower_bound_chain` certificate for a claim the
  checker re-derives from the raw files. Without that, or if the checker rejects it, the finding is `check_failed`.
  A check that throws gets a failed node. Other checks keep running.

### `manifest.params` schema subset

`params` is `null` or an object schema using only: `type` (`object`, `string`, `integer`, `number`, `boolean`),
`properties` (snake_case names, at most 20), `required`, `additionalProperties: false`, `enum` (at most 50 plain values),
`minimum`, `maximum`, `minLength`, `maxLength` (at most 1000), `default`, `description`. Depth at most 4. Banned:
`pattern`, `patternProperties`, `$ref`, `$dynamicRef`, `format`, `$data`, `$async`, arrays, all other keywords.

## Must not

- Do not edit `src/checker.js`, add a certificate kind (`src/checks/kinds.js`) or add a claim source without human review.
- Do not read files inside a finder (the extension process gets `ERR_ACCESS_DENIED`). Do not call the checker or import
  engine, registry or checker modules.
- Do not emit findings without a certificate. Use a signal.
- Do not weaken or delete tests. Do not edit `test/golden/baseline-findings.json` to make a test pass.
- Do not edit `truth.changelog.jsonl` or `out/`. Do not change config without a reason.
- Do not add config keys outside the schema. Do not report done until `checks validate` and `npm test` pass.

## Threat model

- Defended against: a buggy or over-eager agent writing a wrong or dishonest check, and extension code that interferes
  with the checker, the report or other checks.
- Isolation: each extension runs in its own Node process under the permission model (`--permission`, Node 24+; falls back
  to `--experimental-permission`): no file writes, child processes, workers or addons; no network (where the runtime has
  the `net` scope, `net`, `tls`, `http(s)`, `http2`, `dgram` and `dns` calls fail with `ERR_ACCESS_DENIED`; `--allow-net`
  is never passed; older runtimes get the best-effort lint below); reads only `src/`, `node_modules/`, `package.json`,
  the config schema and its own file; empty environment, 128 MB heap, 10 s timeout, output size limit. A crash or timeout
  fails only that check's node.
- Verification: the parent re-checks every proof with the independent checker, then rebuilds every displayed field from the
  accepted proof. Only `id` and the proof come from the finder. A second finding for the same claim becomes `check_failed`.
  Findings whose id matches no claim get a synthetic name and never count as items.
- Text: extension text is cleaned when read and escaped again in `report.md`. Limits: title 80, question 200,
  how_it_decides 500, headline 200, error 300, evidence fields 120. Each check returns at most 1,000 findings and 1,000 signals.
- Not defended: the permission model is young. On a runtime without a `net` permission scope, network denial is a
  best-effort lint (rejected module imports and blocked global clients), not an OS sandbox. The import lint is not a sandbox.
  An extension is still code you run: review it like any dependency.
