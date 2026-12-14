# Project Lumen — which committed dates cannot all be true?

This fictional plan contains 31 items, 22 tracker dates and four status report claims.
The demo checks each commitment against the earliest finish forced by the plan.
A checked contradiction rules out that date under the stated facts and assumptions.
**No contradiction found** gives no assurance of delivery. Staffing, resource
contention and delays outside the export can all push work later.

## Run

Use Node 22 or newer. From this directory, run

```sh
npm ci
npm test
npm run demo
```

Agents drive the tool through `npm run truth -- <command>` (see [AGENTS.md](AGENTS.md)); `npm run demo` is the same as `truth run`.

Open [the human report](out/report.md) or [the v2 JSON](out/report.json).
The demo uses graph traversal and an independent checker. The tests also use
the optional Z3 model to verify selected scenarios and suggested changes.

## Reading the results

| Status report commitment | Result with the default configuration |
| --- | --- |
| Jan 20 launch | Cannot be true — the chain reaches Jan 23 |
| Jan 14 Payments GA | No contradiction found |
| Feb 20 Mobile feature completion | No contradiction found |
| Jan 10 delivery of Payments API to Mobile | Cannot be true — the provider chain reaches Jan 13 |

The launch proof starts with 21 days waiting for sandbox access, adds 11 days
of estimated work and 8 days of team rules. That is 40 days from Dec 14.
The commitment allows 37. The breakdown attributes the **whole chain**, since
several different changes could each eliminate the same three-day gap.

The five tracker conflicts are LUM-111, LUM-130, LUM-137, LUM-141 and LUM-142.
The launch appears in both sources. JSON preserves each source record under
its own ID, so there are seven checked contradictions on six distinct items.
Markdown combines identical explanations. `summary.items_checked` counts
distinct subjects. The other summary counts are per enabled source record.
Coverage counts all tracker rows, usable planned dates, available minimum
durations and rows with prerequisites, regardless of switches.

### Changes from the solver demo

- Payments GA previously said “possible only if optimistic” and Mobile said
  “proved possible”. Both now say “No contradiction found”. The report uses
  minimum durations only. A maximum-case miss cannot refute a commitment.
- Launch and the cross-team delivery retain their original lower bounds.
  A cross-team claim checks the provider's finish against the consumer's
  needed-by date. The consumer's own duration does not enter this proof.
- Missing minimum work contributes zero only to a lower bound. The proof must
  mark that step explicitly. If the remaining evidence cannot refute the date,
  the result is unknown. Missing maximum estimates do not affect a minimum check.
  An invalid tracker deadline affects its own check, independently of other dates.
- Completed items consume zero remaining days and finish on day zero. Their
  stale blocks, past estimates and incoming dependencies are ignored. A rule
  can still impose a wait on a successor. Completed predecessors appear in
  certificates with zero time, so the checker can verify the outgoing edge.
- Rejected evidence yields `check_failed` with diagnostics and no published
  verdict, dates, proof or options. Unknowns name the missing fields.

## Inputs and configuration

[The export](data/lumen-export.csv) supplies remaining durations, dependencies,
earliest unblock dates and planned finishes. The optional `type` column
identifies milestones independently of missing estimates. With no type, a
zero-to-zero range denotes a milestone and other rows default to task.
[Claims](data/claims.json) transcribe [the status report](data/status-report.md)
and set day zero. Dependencies must form a DAG after ignoring incoming edges
to completed work. Planned finishes are deadlines, never mandatory start times.

[truth.config.json](truth.config.json) follows the [2020-12 JSON Schema](truth.config.schema.json).
The loader lists unknown keys by path, including unsupported settings such as
`checks.stale_export_days` and unknown extension ids under `checks.extensions`.
The export age limit now lives in `checks.extensions.stale_export.params.max_age_days`.
Rule IDs must be unique. See [AGENTS.md](AGENTS.md) for the check registry and
how to add a check.

- `calendar.mode` defaults to `calendar`. With `working_days`, each step after
  today skips configured weekend weekdays (Sunday is 0) and holiday dates.
  An excluded deadline rounds back and an excluded unblock date rounds forward.
  All duration, attribution and gap counts use the selected unit.
- `handoff_buffer` takes `days` and `applies_to: "into_non_milestones"`.
  For selected target types use `{"days":2,"applies_to":"into_types","into_types":["task"]}`.
  `freeze_before` takes `days` and `milestone_ids`. Each rule sets a minimum
  separation after each direct prerequisite. Overlapping requirements use the
  largest gap. Generated read-backs and affected edges (prerequisite first)
  are included in JSON.
- `checks` switches tracker, status deadline and cross-team checks independently.
  `checks.min_miss_days` defaults to 1. Smaller verified misses retain their
  certificates and appear under `below_threshold` in the summary. Misses at or
  above the threshold count as contradictions.
  `labels` customizes display wording. The supported missing-duration policy is
  `zero_lower_bound`.

## Verification

[The scheduler](src/schedule.js) takes the latest of today, the unblock date and
each prerequisite finish plus its applicable gap. It adds minimum work and
traces the controlling path. [The engine](src/engine.js) builds a certificate
for a miss or a scoped schedule for a complete, non-refuted case.
[The checker](src/checker.js) imports only Node built-ins. It reads the original
files with separate CSV, calendar and rule logic, binds the claim and case,
checks links and arithmetic, and verifies the deadline comparison. A witness
must cover exactly the subject and its active prerequisites. The JSON includes
input SHA-256 hashes, certificates and witnesses for replay. Lean verification
is planned.

[Decision options](src/options.js) replay each hypothetical change against all
paths. Each option reports the new earliest finish and whether that lower
bound meets the original commitment. Decide now lists changes that close the
gap individually. Re-estimation needs evidence. Replan shows the earliest
date under the unchanged plan and the result of removing each dependency
on the proof chain, even when another path still forces a miss.

[Randomized tests](test/oracle.test.js) enumerate legal start assignments for
300 deterministic small plans in both duration cases. They check every accepted
bound against the true optimum, validate accepted witnesses independently and
try conflicting evidence, including stale blocks on completed work.
