# Proposal: Truth Tools — which committed dates in this plan cannot all be true?

Status: draft 7, 2026-12-14. Owner decisions: D1–D7, D9 and D10 taken;
D8 and D11 open, plus the open questions at the end.
History: draft 1 cited code (wrong user); draft 2 was Jira-only (wrong scope);
draft 3 was tool-agnostic but too large; draft 4 cut it to a "truth brief" and
a report check and deferred formal verification; draft 5 put formal
verification at the centre, aimed it at four questions and a solver, and its
demo gate failed on review. Draft 6 fixed the question and put the checker
first. Draft 7 updates the text to the built spike: an AI agent drives the tool
through files and a CLI, and the dashboard is read-only.
Background: [Lean research note](../research/lean-formal-validation.md),
[product review](../product-review.md),
[demo v1 report](../../spikes/lumen-feasibility/out/report.md),
[interface design](../design/interface.md),
[agent interface](../design/agent-interface.md),
[check registry](../design/check-registry.md),
[interface prototype](../../spikes/ui-prototype/).

## Verdict

1. **One question.** *Which committed dates in this plan cannot all be true?*
   Not "will we make it", not "is this at risk". A date either contradicts
   other dates in the same plan, or it does not.
2. **Strong claims are refutations.** The only strong output is "cannot be
   true — and here is the chain that misses by at least N days". The weak
   output is "no contradiction found", which is not a commitment and is never
   shown as one.
3. **The data is already in the tracker.** Due and planned dates, dependency
   links, blocked-until dates. Durations are optional, and only needed along
   the chain to the date being checked. No estimate ranges are required, so
   the tool works on the data a team actually keeps.
4. **Every miss is attributed.** Days from hard facts, from the team's own
   rules, and from estimates are counted separately. A rule the team cannot
   defend is removed, and the verdict is recomputed. The day split is in demo
   v2. The agent changes a rule with `truth rules update|remove --reason`, and
   the next run recomputes every verdict. A with-and-without preview of one
   rule is planned, not in the demo.
5. **Fail closed.** Nothing is displayed as a verdict unless the independent
   checker accepted the argument. A rejected argument shows "could not be
   verified", never the verdict the engine wanted.
6. **The differentiator is the checked refutation, not the solver.** The
   reasoning is a critical-path calculation over a graph, which is ordinary
   project-management arithmetic. What is not ordinary is an independent
   checker (in demo v2), a receipt a third party can re-verify (planned), and
   — planned, after the checker is hardened — a proof that its core rule is
   sound. The proof is trust rung 3: nothing claims it before F6 passes.
7. **Z3 is not in v1.** Capacity limits, release windows and combined repairs
   are the questions that need a solver. They come after the checker is
   trustworthy, and only on request.
8. **Open source, local, no account, no telemetry, no marketing, no revenue.**
   Unchanged from draft 4.

Who it is for: project managers, technical programme managers, scrum masters
and team leads, on any tracker. They know how software delivery works:
tickets, dependencies, estimates, QA and releases. They do not read checker
code, and they do not edit config. They read a read-only dashboard. An AI agent
does the editing for them. The dashboard must still show how every
verification is set up: what it reads, which rule it applies, and how far to
trust it. They should not meet a solver, a file format or a config key unless
they ask for one.

## Who drives what

The AI agent drives the tool. The human reads and decides.

```text
 AI agent ──truth CLI (every write needs --reason)──▶ truth.config.json
    ▲                                                 truth.changelog.jsonl
    │                                                 data/*
    │                                                        │
    │ pasted request                                         ▼
    │                                       engine ─▶ independent checker
    │                                                        │
 human ◀── dashboard (read-only) ◀── out/report.json ◀───────┘
    └── "Ask agent" button copies a request ──────────────────▶ (to the agent)
```

| Who | Does | Through |
| --- | --- | --- |
| AI agent | Edits config, rules and checks. Runs the engine. Explains results. | Files and the `truth` CLI |
| Human | Reads what is wrong, what changed, who changed it and why. Decides. | The dashboard |

The dashboard has no edit forms. Each "Ask agent" button copies a short request.
The human pastes it into their agent. The modal says: "Read-only. Copy this and
paste it into your AI agent."

**CLI.** `truth run`, `status`, `explain <id>`, `schema`, `config get|set|unset
<path>`, `rules list|add|update|remove`, `checks
list|enable|disable|new|validate` and `history`. Every command takes `--json` and
`--actor`. Exit code 0 means ok. Exit code 1 means rejected: validation errors,
a missing `--reason`, no report yet, or a failed `checks validate`. Exit code 2
means a usage error.

**Writes.** Every write needs `--reason`. The CLI validates the whole config
against the schema before it writes. It writes atomically. A rejected write
changes nothing.

**Change log.** `truth.changelog.jsonl` records each change: actor, source
(`cli`, `direct-edit` or `init`), path, before, after, reason and config hash.
A hand edit of the config is detected on the next `run` by the config hash. It
is logged as `direct-edit` with `reason: null`, and the dashboard flags it as
"No reason given".

**History.** `out/history/` keeps the last 20 runs. Each report carries
`changes = {previous_run, config, inputs, verdicts}`, compared with the previous
run. `previous_run` is `null` on the first run.

## What draft 5 got wrong

These were found by the council review of draft 5, and each one is a defect in
this proposal, not in its reviewers.

| # | Finding | Consequence here |
| --- | --- | --- |
| 1 | The model was never a solver problem. It is the Critical Path Method, and the demo's proof chains come from plain JavaScript graph passes. Z3 added nothing to them. | v1 is a graph pass plus a checker. Z3 is deferred to the capacity and repair questions. |
| 2 | The real problem is inputs. Trackers rarely hold remaining-duration ranges, and a Linear estimate is a complexity point, not a number of days. | v1 needs dates, links and blocks. Durations are optional and may be missing. |
| 3 | A verdict could be manufactured by discretionary rules. Remove the QA buffer or the freeze, and Jan 20 becomes feasible. | Rules are typed templates and attributed. Confirming each rule and showing the verdict with and without it is planned, not in the demo. |
| 4 | The output misled. "Move the date to Jan 23" sat in a list of ways to *keep* Jan 20. "Cut the estimate" was a wish, not a decision. "PROVED POSSIBLE" read as a commitment. | Options are split into "decide now" and "re-plan". The word PROVED is retired from date claims. |
| 5 | The checker failed open. The report headline said impossible and "independently re-checked" while the checker was rejecting the chain. The summary text was hardcoded. A reviewer reproduced a false accepted certificate: a done item with a stale block. The checker shared date code with the engine. | Step 1 exists only to fix this, and its gate is written to fail if any of it returns. |

The demo itself is not wasted. Its data, its chain and its arithmetic are
reusable. Its checker and its report are not.

## The question

### Verdicts

| Verdict shown | Means | Ships with it |
| --- | --- | --- |
| **Cannot be true** | A chain of the plan's own facts misses the date. | The chain, the miss in days, and the attribution. |
| **No contradiction found** | Nothing in the supplied data refutes the date. This is not a forecast. | The facts used, and the facts missing. |
| **Unknown** | The data cannot decide it. | The exact missing fact, as one request. |
| **Could not be verified** | The checker rejected the argument, or the check itself crashed. | The checker's reason. Never a verdict. |

"Could not be verified" is not a fifth kind of answer. It is the fail-closed
path, and it outranks the other three: if the checker did not accept the
argument, the other three are not shown.

The asymmetry is the product. "Cannot be true" is strong and checkable.
"No contradiction found" is weak, and is worded so that no reader hears a
promise. The tool never says a date will be met, and never scores one.

### The chain

```text
committed date  +  dependency links  +  blocked-until dates
                +  optional minimum durations on the chain only
                          │
                          ▼
              one chain, latest possible start
                          │
                          ▼
        chain total  >  days available to the date ?
                          │
             yes ─────────┴───────── no
              │                      │
              ▼                      ▼
      refutation candidate     no contradiction found
              │                (+ the facts that are missing)
              ▼
      independent checker            ← fails closed
              │
        accept ┤ reject
              ▼        ▼
        verdict   "could not be verified"
              │
              ▼
      receipt: printable + JSON
```

Two rules keep this honest:

- **A missing duration counts as 0 inside a refutation chain.** Zero is a
  lower bound, so the real chain can only be longer and the real miss only
  larger. The receipt names the missing values and marks them as assumed.
- **A missing link or a missing blocked-until date counts as unknown, not as
  absent.** Assuming no dependency would shorten the chain, which is the
  unsafe direction. So a missing link blocks that chain and shows as Unknown.
  The blocked-until half is in demo v2. The missing-link half is planned, not
  in the demo: the demo loader requires a `depends_on` column and fails the run
  if it is absent, rather than producing Unknown per claim.

That second rule is why one long chain of hard facts can refute a date on
incomplete data, while no chain can ever *support* a date on incomplete data.

Two teams need no special case. If team A says "we need B's item on Jan 10" and
team B's own chain cannot finish before Jan 13, those are two committed dates
and one dependency link. The same pass reports the same kind of refutation, and
the receipt names both sides.

### A worked refutation

This is the Lumen launch date, with the numbers demo v2 produced. Calendar
days, day 0 = 2026-12-14.

```text
Claim:    LUM-130 launch on 2027-01-20         (day 37 from today)

Chain to the date
  LUM-141 blocked until 2027-01-04             hard fact    day 21
  LUM-141 minimum duration 6 d                 estimate     day 27
  QA buffer 3 d (rule R-QA)                    team rule    day 30
  LUM-142 minimum duration 5 d                 estimate     day 35
  code freeze 5 d (rule R-FREEZE)              team rule    day 40
  LUM-130 milestone                            hard fact    day 40
                                                          ───────
  earliest the chain allows                               day 40
  available                                               day 37
  miss                                                    ≥ 3 days

Verdict: cannot be true. The plan misses this date by at least 3 days.
Receipt: the six facts above, R-QA, R-FREEZE, calendar mode, and any
         value assumed to be 0. Source row ids and the name of who
         confirmed each rule are planned additions to the receipt.
```

### Attribution

The 3-day miss is smaller than either rule's contribution. That is the
council's point 3, visible in the data:

| Chain without | Earliest finish | Against Jan 20 |
| --- | --- | --- |
| Nothing removed | Jan 23 (day 40) | misses by 3 |
| R-QA removed | Jan 20 (day 37) | fits, exactly |
| R-FREEZE removed | Jan 18 (day 35) | fits, by 2 |
| Both rules removed | Jan 15 (day 32) | fits, by 5 |

Demo v2 reports the three-way day split (21 · 8 · 11) but not this
with-and-without table; recomputing the chain without each rule, and printing
both verdicts, is planned, not in the demo.

So the refutation is real *given the team's rules*, and it disappears if the
team drops either rule. Both rules are discretionary. The designed receipt
carries them with their confirmation. The dashboard shows each rule, with its
delayed links, one click from the verdict. A team that says "we do not really hold the freeze" gets
the honest answer: no contradiction found, two days of slack.

Days are split three ways, and demo v2 prints that split:

| Source | Days in the chain | Can the user change it? |
| --- | --- | --- |
| Hard facts: blocks, external dates, dependency order | 21 | Only with evidence, and only by the owner of that fact |
| Team rules: buffers, freezes, handoffs | 8 | Yes, through the agent and with a reason, but the rule then changes for every affected link |
| Estimates: minimum durations | 11 | Yes, with a reason; later, against the team's own history |

## Rules are typed templates, not prose

The AI does not write logic from open-ended English. It picks a template,
fills it, and reads it back. Two templates exist in demo v2:

| Template | Reads as | Parameters |
| --- | --- | --- |
| `handoff_buffer` | "A 3-day handoff buffer applies before a non-milestone can start after any prerequisite finishes." | `days`; `applies_to: "into_non_milestones"`, or `applies_to: "into_types"` with `into_types: ["task", …]` |
| `freeze_before` | "A 5-day code freeze applies after each direct prerequisite of LUM-130." | `days`; `milestone_ids: ["LUM-130"]` |

The template names are exactly `handoff_buffer` and `freeze_before`, the
strings the loader accepts. The demo's two rules are R-QA, a 3-day
`handoff_buffer` into non-milestones, and R-FREEZE, a 5-day `freeze_before` on
LUM-130.

**Blocked-until is not a rule.** It is a hard fact on the item
(`blocked_until_earliest` in the export). Its days are attributed to hard
facts, never to team rules, so dropping a rule can never remove a block.

Planned, not in the demo: a `no_work_window` template for change freezes and
shutdowns. Today a non-working day belongs in `calendar.holidays`, which is a
calendar setting and applies to the whole plan rather than to one link.

Each rule shows three things. The first two are in the demo (`truth rules list`
and the rule drawer in the dashboard); the third is planned, not in the demo.

1. **Plain English read-back**, one sentence, no jargon. The dashboard shows a plain rule name, for example "Handoff buffer +3d". Generated from the
   template and its parameters, never written freehand.
2. **The links it touches**, counted and listed: "12 of 20 dependency links —
   every link into a non-milestone item." A rule that touches more than the
   user expected is a rule that will move the verdict.
3. **The preview** (planned): the verdict with the rule, and without it. If
   those two differ, the confirmation screen says so in one line.

Rules are stored in the config and shown on the Checks & Rules tab. An agent
changes them with `truth rules add|update|remove --reason`. Each change goes to
the change log. The dashboard has no rule editor. The owner and confirmation
date on a rule are planned metadata, not in the demo. A rule is a named object,
not a sentence in a chat.

Estimates get the same treatment later, not in v1. For now the tool takes a
minimum duration per item and asks for it only on the chain to the date.
Recording who gave each duration is planned, not in the demo. When the team's
own history exists, the same chain can be re-run with the history's lower
bound, and the receipt shows both. That is the honest way to challenge
optimism: with the team's own numbers, not with a lecture.

## Fail closed

Draft 5's report proved why this rule needs to be a constraint, not a habit.

```text
engine result ──► argument ──► checker ──► accept ──► verdict displayed
                                    │
                                    └─ reject ──► "could not be verified"
                                                  + checker's reason
                                                  + no headline, no summary
```

Requirements:

- Every displayed verdict carries the checker's own verdict for that claim.
  The renderer has no other source.
- Report text is generated from results. No constant claim sentence, no
  hand-edited summary, no fallback prose that asserts anything.
- A checker crash is a "could not be verified", never an "unknown".
- The checker has its own calendar code, its own CSV parser and its own chain
  rules. It does not import the engine, the model or the solver.
- One deliberate bug in the engine must weaken the output to "could not be
  verified". It must never strengthen it. This is a test, not a hope.

## The machine-checked core

This is the part a Jira filter cannot copy, so it is worth stating precisely —
including what it does not cover.

```text
  trusted base (stated in every receipt)
  ┌──────────────────────────────────────────────────────┐
  │ the input data          the column mapping           │
  │ the confirmed rules     the file parser              │
  │ the Lean kernel         the theorem statement        │
  └──────────────────────────────────────────────────────┘
  outside the proof: the JavaScript checker itself,
  the engine, the UI, and any future solver
```

Track, in order. Each step has a gate.

| # | Step | Gate |
| --- | --- | --- |
| F1 | Fix the checker defects from draft 5 | Tamper suite fails closed; no false certificate accepted by an outside reviewer |
| F2 | Brute-force oracle on small plans (exhaustive search over short chains) | Checker agrees with the oracle on every generated small plan |
| F3 | Property: an accepted impossibility proof and an accepted feasible schedule can never coexist for the same claim | Property holds on 10,000 generated plans, then stays in CI |
| F4 | Checker gets its own calendar arithmetic, written separately from the engine's | Both agree on generated calendars; a seeded calendar bug is caught by the other |
| F5 | Decide calendar semantics: calendar days or working days with weekends and holidays, configurable | One documented default, one switch, every receipt states which was used |
| F6 | Lean 4: *every refutation chain the checker accepts is a lower bound on every legal schedule* | Kernel-checked, no `native_decide`; theorem statement reviewed by a second reader |
| F7 | Differential tests: the tested checker against the Lean model on shared inputs | Agreement on fixtures and generated inputs; disagreements triaged, not ignored |

The theorem is deliberately narrow. It is about one chain and one arithmetic
rule, over an abstract schedule: no parser, no CSV, no dates as strings. That
is what makes it provable in weeks rather than years, and it is the same shape
as the [Cedar pattern](../research/lean-formal-validation.md) already used in
this repo's research note.

What this buys: if the checker accepts a refutation, no legal schedule meets
the date. What it does not buy: the parsed dates, the mapping from columns, the
rules as the user confirmed them, and the JavaScript that implements the
arithmetic. Differential testing shrinks that last gap; it does not close it.
Every receipt says so.

Z3 enters only for questions a chain cannot answer: shared people across
parallel work, release windows that open and close, and the cheapest set of
repairs when several dates are wrong at once. Those are search problems, and
that is where a solver earns its place.

## The interface

Full detail in [docs/design/interface.md](../design/interface.md) and
[agent-interface.md](../design/agent-interface.md); the prototype is in
[spikes/ui-prototype/](../../spikes/ui-prototype/). The dashboard is a local
page: no install, no account, no server, no build step. It is read-only. It
loads `out/report.json`, and "Load file" loads another report JSON. The agent
side is the `truth` CLI in `spikes/lumen-feasibility`.

The dashboard has two tabs, plus a detail page that opens from any date:

| Place | Job |
| --- | --- |
| **Dates** (home) | The count of "Cannot be true" and the count of "Not proven wrong". "What changed". One timeline card per impossible date. |
| **Date detail** (one click) | Verdict, trust badge, stacked proof timeline, proof chain, options, checker proof and input hashes. Print and JSON receipt. |
| **Checks & Rules** | The pipeline (sources, rules, checks, certificate kinds, checker). Team rules with their delayed links. Check switches, calendar and config hash. |

Overlays: "How it's checked" opens the Trust & audit drawer. "?" opens "How to
read this" in four lines. "Load file" opens the report loader. Each "Ask agent"
button opens a modal with the request to copy.

**Dates, in detail.**

- **Counts.** "N Cannot be true" and "N Not proven wrong".
- **Timeline card.** One card per impossible date. It shows "claimed →
  earliest", the plain names of the rules that add days (for example "Handoff
  buffer +3d"), a source badge (Status report, Tracker or Cross-team) and one
  suggested action.
- **Suggested action.** The card never suggests a rule waiver or a rule cut
  when another option exists. The engine orders the fix options: unblock,
  shorten a rule, descope, re-estimate, and waive a rule last.
- **Not proven wrong.** A collapsed list, labelled "not the same as on track".
  It is never green.
- **What changed.** Edits first, then the effect on dates. One row per item.
  The block is hidden on the first run. A direct edit with no reason shows
  "No reason given".
- **Warnings.** Checks that emit signals show "Warnings", not proofs.
  Custom checks show warnings, not proofs.

| Element | Behaviour | Status |
| --- | --- | --- |
| Plain labels | "Cannot be true", "No contradiction found", "Unknown", "Could not be verified". The home list says "Not proven wrong" for "No contradiction found". No solver, no proof-script, no logic vocabulary. | in demo |
| Proof one click away | The chain as a stacked timeline, with the due date marked and each step listed. | in prototype; links to source rows planned |
| Trust badge | Each verdict has a trust badge. The Trust & audit drawer shows the ladder and the Lean status from `meta.lean.status`. | in prototype; a "highest rung" line per verdict is planned |
| Read-only dashboard | No edit forms. "Ask agent" copies a request for the agent. | in prototype |
| What changed | Reads `report.changes`. Shows who changed what and why. | in prototype |
| Receipt | One-page print and a JSON download per date. A third party can re-verify the JSON without the tool's UI. | print and JSON in prototype; standalone verifier planned |
| Two kinds of option | "Keep <date>" (`decide_now`) and "Re-plan". Never mixed. | in demo |

The trust ladder. The drawer shows the ladder for the whole report. A line
for each verdict is planned.

```text
  3  the checker's core rule is proven in Lean          planned
     "the arithmetic behind this checker is proven"
  2  an independent checker re-derived the argument     now
     "a second program, reading your raw files, got the same result"
  1  the tool found this chain                          now
     "the tool found a chain that misses by at least 3 days"
  0  nothing accepted                                   always possible
     "could not be verified"
```

Rung 3 is never claimed until F6 passes, and then only for the arithmetic, not
for the data. Today `meta.lean.status` is `planned`. A consumer that finds no
value shows it as unknown, never as verified.

### Decide now, or re-plan

| Bucket | Options | What it means |
| --- | --- | --- |
| **Decide now** (`Keep <date>` in the UI) | Unblock earlier (needs an external owner). Shorten a rule. Descope. Re-estimate, only with evidence. Waive a rule, always last. | A change that could keep the date. |
| **Re-plan** | Plan for the later date. Split a dependency (a design choice; it changes the plan). | A change to the plan, or an acceptance of the later date. |

Chain splitting and dependency removal live under Re-plan, not Decide now,
because they change the plan rather than confirm it. A shorter chain is not
automatically a better outcome.

Every option states its recomputed effect: the new earliest date, and whether
the commitment is then met. "Earliest Jan 19; Jan 20 is met", or "Earliest
Jan 22; Jan 20 is still missed". An option never says "lowers the minimum by N
days": a shorter chain need not move the item's lower bound, because a parallel
path can still bind. Recomputing the whole graph is what makes the effect real.
The engine does this in `src/options.js`.

Three things never appear:

- **"Move the date" as a way to keep the date.** A later date is the
  consequence of the refutation. It sits under Re-plan, never under Decide now.
- **"Cut the estimate" as a fix.** It is a request for evidence, not a
  decision. The option reads "only if you have evidence".
- **"Lowers by N days" as an option's effect.** The effect is a recomputed
  earliest date and a yes/no on the commitment, not a delta that may not bind.

## Configuration

`truth.config.json`. An agent edits it through the CLI. A human reads it on the
Checks & Rules tab. There is no settings screen. Nothing here is needed on a
first run. These are the keys of the design
(`spikes/lumen-feasibility/truth.config.json` and `src/config.js`); the current
loader accepts all of them.

| Key | Values | Default |
| --- | --- | --- |
| `calendar.mode` | `calendar`, `working_days` | `calendar` (D8 picks the shipped default) |
| `calendar.weekend` | weekday numbers, 0 = Sunday … 6 = Saturday | `[6, 0]` |
| `calendar.holidays` | ISO dates, `YYYY-MM-DD` | `[]` |
| `rules` | array of `{id, template, params}`; the templates are in the section above | `[]` |
| `labels` | the four verdict labels: `contradiction`, `no_contradiction_found`, `unknown`, `check_failed` | "Cannot be true", "No contradiction found", "Unknown", "Could not be verified" |
| `checks.date_contradiction` | boolean | `true` |
| `checks.deadline_claim` | boolean | `true` |
| `checks.cross_team` | boolean | `true` |
| `checks.min_miss_days` | integer ≥ 1 | `1` |
| `checks.extensions.<id>` | `{enabled, params}` for each added check | none |
| `estimates.missing_duration_in_refutation` | `zero_lower_bound` | `zero_lower_bound` |

`checks.min_miss_days` is a reporting filter, not a change to the truth. A miss
smaller than the threshold is still a contradiction; it is kept out of the
headline findings list and never relabelled "no contradiction found".

Two validation rules, and they are the point:

- The file is validated against `truth.config.schema.json`. An unknown key is an
  error that names the key. The tool never silently drops a rule or a check.
- A known key with an unsupported value is also an error.
  `missing_duration_in_refutation` accepts only `zero_lower_bound`, the safe
  direction; `mark_unknown` is planned.

The file is strict JSON: comments are not allowed. The CLI rewrites the whole
file with two-space indentation, so hand formatting is not kept.

A config file that the tool cannot fully honour fails, naming the key. Silently
dropping a rule is the fail-open bug again, applied to configuration.

Planned, not in the demo:

| Idea | Intent |
| --- | --- |
| `columns` mapping (item id, title, due, planned start, dependencies, blocked-until, duration, status) | First-run alias table, then a column picker. The demo requires fixed column names. |
| `checks.stale_export_days` | Warn when the export is older than N days. |
| `estimates.missing_duration_in_refutation: mark_unknown` | The conservative alternate to the zero lower bound. The demo rejects it. |
| a minimum chain length threshold | Hide one-link chains from the headline list; the key name is not fixed. |

## Weekly watch

Early, not late. A stored refutation is worth little; a stored *assumption* is
worth a lot.

- When a date has no contradiction, the tool stores the facts the date depends
  on: the blocked-until date on the chain, the links, the minimum durations,
  the rules.
- Each week the same facts are re-read and re-checked. The first break is the
  alert: "the assumption this date depends on broke".
- The alert says what changed, not just that something changed: which row, old
  value, new value, effect on the chain.
- No new data means no change, not a green light. A stale export is stated as
  stale.

This is the watermelon detector, and it is a weekly job, so it ships with the
first usable version rather than with 1.0.

## Validation

The gate that decides whether any of this is worth building.

**Design.** Ten past milestones from real programmes. Five of them were
delivered on time; those are the controls. Each one is checked blind: someone
else selects the milestones and prepares the exports as they existed at the
time. The tool is not tuned between runs.

**Gate.**

| Measure | Target |
| --- | --- |
| Actionable contradictions, found ≥ 2 weeks before the official re-plan | ≥ 2 |
| False accusations on the five controls | 0 |
| Milestones where a verdict is decided (not Unknown) | ≥ 60% |
| Median time to prepare one milestone | < 15 minutes |

**Stop or redesign** if any measure fails. A tool that cannot find a real slip
in hindsight will not find one live, and zero false accusations is not
negotiable: one bad accusation costs more trust than ten correct ones earn.

The five on-time controls are the important half of this test. A tool that
accuses everything passes the first row and fails the point.

## How checks are set up and extended

Users must see how each verification is set up. Their AI agents will also add
checks. The design makes that safe: a new check cannot make the dashboard say
"cannot be true" without a proof. Contract:
[check-registry.md](../design/check-registry.md). Agent rules:
[AGENTS.md](../../spikes/lumen-feasibility/AGENTS.md).

```text
 sources ─▶ rules ─▶ checks (finders) ─▶ certificate kinds ─▶ independent checker ─▶ results
                          │                                          │
                          └─▶ signal (no proof) ─▶ "Warnings" list, never a contradiction
```

The dashboard draws this pipeline as the "How it checks" card on the Checks &
Rules tab. The card is collapsed on narrow screens. Custom checks show
"Warnings", not proofs. The engine report still calls the one certificate kind
"Lower-bound chain". The dashboard shows it as "Earliest-date math".

**Core idea: finders are untrusted, certificate kinds are trusted.** Anyone can
add a finder, including an AI agent. A finder that claims "cannot be true" must
emit a certificate of a known kind. Today there is one kind,
`lower_bound_chain`. The independent checker verifies the certificate against
the raw files, and the checker decides, not the finder. A finder with no
certificate can only emit signals. A finder that throws, or whose certificate
the checker rejects, gives `check_failed`, never "cannot be true". An extension
can emit only signals or certificates of existing kinds. A new certificate kind
is a core change and needs human review.

| Tier | Meaning | Shown as |
| --- | --- | --- |
| `core_verified` | A core-kind certificate, accepted by the independent checker | "Re-checked by independent checker" |
| `extension_verified` | A non-core certificate kind, accepted by its own verifier. None exist today. | "Checked by an extension verifier (not core-reviewed)" |
| `signal` | No certificate | "Signal: worth a look, not a proof" |

Lean status is a separate field on each certificate kind: `planned`,
`in_progress` or `proven`. For `lower_bound_chain` it is `planned`. The report
also carries `meta.lean.status`, which is `planned` today. The soundness proof
is planned, not built.

**The AI-agent path.**

1. `truth checks new <id> [--signal]` creates the extension file and its test
   file.
2. The agent fills in the manifest and `run`, and writes real tests.
3. `truth checks enable <id> --reason "..."` switches it on.
4. `truth checks validate` must pass. It checks the manifest, the certificate
   kind and the tests. It runs the finder on four scenarios: the demo data,
   today shifted by -30 and +30 days, and one duration changed. It accepts each
   certificate and rejects a tampered copy.
5. `npm test` must pass. Then `truth run`. The new node appears in the
   dashboard.

An agent must not: edit `src/checker.js`, add a certificate kind or a claim
source without human review; read files inside a finder; call the checker or
import engine, registry or checker modules; emit a finding without a
certificate (use a signal); weaken, skip or delete tests, or edit the golden
baseline to pass one; add config keys outside the schema; edit the change log
or `out/`; change config without a reason.

**Threat model.** The design defends against a buggy or over-eager agent, and
against extension code that interferes with the checker, the report or other
checks.

- **Isolation.** Each extension runs in its own Node child process under the
  permission model (`--permission`). It cannot write files, start child
  processes, start workers or load addons. It reads only the spike's `src/`,
  `node_modules/`, `package.json`, the config schema and its own file. Its
  environment is empty. It has a 128 MB heap, an output size cap and a 10
  second timeout. A crash or timeout fails only that check's node.
- **Verification.** The parent re-checks every proof, then rebuilds every
  displayed field from the accepted certificate, so the finder's own words
  never reach the screen. Each finding must match a claim the core derived from
  the raw files, and a second finding for the same claim becomes
  `check_failed`.
- **Not defended.** The sandbox does not restrict network access. The import
  lint in `checks validate` is best effort, not a sandbox. An extension is code
  you run, so review it like any dependency.

**What needs a human.** A new certificate kind or a new claim source changes the
checker. That is a core change. It needs human review, its own checker tests and
a Lean target. Until then its findings show `extension_verified`, not
`core_verified`.

## Demo results

Demo v2, run on 2026-12-14 on fictional Project Lumen: 31 items, 22 of them
with committed dates, 3 teams, default calendar mode. Full output:
[out/report.md](../../spikes/lumen-feasibility/out/report.md) and the
machine-readable [out/report.json](../../spikes/lumen-feasibility/out/report.json)
(`truth-report/v2`, which the [prototype](../../spikes/ui-prototype/) reads).

**Verification state, run on 2026-12-14:**

| Check | Result |
| --- | --- |
| Engine tests (`npm test` in `spikes/lumen-feasibility`) | 141 pass, 0 fail |
| UI tests (`node --test test/*.test.js` in `spikes/ui-prototype`) | 46 pass, 0 fail |
| `npm run check:validate` | 5 checks valid |
| 26 demo findings against the golden baseline | Match (`test/registry.test.js`) |

The engine tests include a brute-force cross-check on 300 random small plans.
The checker imports only Node built-ins.

| Finding | Result | Days from hard facts · rules · estimates | First "decide now" option |
| --- | --- | --- | --- |
| Launch LUM-130 committed Jan 20 | Cannot be true. Misses by at least 3 days; earliest Jan 23. | 21 · 8 · 11 | Unblock LUM-141 by Jan 1 |
| Mobile needs Payments API LUM-112 by Jan 10 | Cannot be true. Earliest Jan 13. | 17 · 3 · 10 | Unblock LUM-111 by Dec 28 |
| Tracker dates LUM-111, LUM-137, LUM-141, LUM-142 | Each cannot be true. Misses by 1–3 days. | e.g. LUM-141: 21 · 0 · 6 | e.g. unblock LUM-141 by Jan 2 |
| 19 other committed dates, including Payments GA and Mobile v3.0 | No contradiction found. This is not a promise they will hold. | — | — |

The summary lists 7 contradictions across 6 distinct items, because the
launch appears both in the status report and in the tracker.

**Check registry.** The engine runs checks through a registry. Verdicts match
the pre-refactor baseline: 7 contradictions, 19 no contradiction found, 0
unknown, 0 `check_failed`. All 26 findings keep the same verdicts and the same
option sets as the pre-refactor report; only the option order changed. The
golden test fixes each finding's options and their order. The engine sorts
options by priority, with a rule waiver last.

**Two example signal extensions.** `done_with_open_blocker` and `stale_export`
are signal checks. They produce 0 signals on the demo data, because no item
triggers them. So the Warnings list is not shown with data in the demo.

**First-visit review.** A reviewer in the role of a project manager who reads
little, using the Gemini 4 Neon model, rated the first visit "Mostly". It gave
12 findings. All 12 are fixed. The main fixes:

- The home card never suggests a rule waiver first.
- The pill reads "How it's checked" and has no check mark.
- "?" explains how to read the page.
- The dashboard shows a read-only cue.
- Each date has a source badge.
- Rules have plain names.

The review notes are not in the repo.

**What changed from demo v1:**
- **Fails closed.** Every verdict and sentence comes from data the checker
  accepted. Re-tested by hand: making LUM-160 take 33 days now yields a
  correct, longer accepted chain (misses by at least 4 days). Earlier, the
  headline stayed wrong while the check failed.
- **Done items.** A done item with a stale blocked date no longer creates a
  false "cannot be true". Re-tested by hand.
- **Refutation-only labels.** "Payments GA only if optimistic" becomes "No
  contradiction found": the tool claims only refutations.
- **Options.** Moving the date is offered only under "Re-plan", never as a way
  to rescue the original date. Re-estimates say "only if you have evidence".
  Splitting a dependency is also under "Re-plan", because it changes the plan.
- **Each option shows its effect.** The engine re-runs the chain with the
  change and reports the new earliest date and whether the original commitment
  is met. The tool never shows an estimated "saves N days".
- **Noise threshold.** `checks.min_miss_days` (default 1) sets the smallest
  miss that counts as a contradiction. Smaller misses are reported as
  `below_threshold`.
- **Strict config.** `truth.config.json` is validated against a JSON Schema.
  Unknown keys are rejected, so a typo cannot silently turn off a check.
- **Agent-driven.** The CLI, the change log and `report.changes` exist. The
  dashboard is read-only.

**Known gaps:**
- The Lean soundness proof is planned, not built (`meta.lean.status` is
  `planned`).
- Extensions are sandboxed for files, processes and environment, but not for
  network access.
- History snapshot file names contain ":" (an ISO timestamp). That is not valid
  on Windows.
- The engine report still uses the term "Lower-bound chain". The dashboard
  relabels it "Earliest-date math".
- CLI writes re-serialise the config JSON. The file is strict JSON, so there
  are no comments to lose, but hand formatting is not kept.
- The demo data triggers 0 signals.
- Working-day mode on the headline is configurable and tested, but off by
  default.
- The weekly watch, the printable standalone verifier and any real tracker data
  are not in the demo.

## Why this is different

AWS Bedrock Guardrails "Automated Reasoning checks" validate AI answers
against written policies with formal verification, and return a proof or a
counterexample instead of a probability. It reached general availability on
6 August 2025
([AWS announcement](https://aws.amazon.com/about-aws/whats-new/2025/08/automated-reasoning-checks-amazon-bedrock-guardrails)).
The shape is the same: encode the rule, reason over it, keep the explanation.

| | Bedrock Automated Reasoning checks | Truth Tools |
| --- | --- | --- |
| Subject | one AI answer | one committed date in a plan |
| Rules from | company policy documents | the team's own rules, as typed templates |
| User | compliance and platform teams | project and programme managers |
| Output | valid, invalid, translation ambiguous | cannot be true, no contradiction found, unknown |
| Runs | AWS cloud | the user's machine |

**Novelty, stated carefully.** An earlier market scan found no tool that
applies checked refutations to project dates. That is "found none", not "none
exists". Verification is routine in chip design, avionics and cloud policy
engines; the project-management market sells dashboards, rollups and
forecasts. The claim to make is "we could not find it", and the search notes
stay in the repo so a reader can check the claim.

The reason to build this is not novelty. It is that a checked refutation is
the one answer a dashboard cannot give, and the one a programme manager
currently has to win by argument.

## Honest limits

| Limit | What it means | What we do about it |
| --- | --- | --- |
| **Every verdict is relative** | "Cannot be true **given these facts and these rules**". Never "you will miss the date". | Every verdict prints its facts, its rules and its missing values. |
| **Trackers are thin** | Dependencies are often absent. Linear has no dependency relations in its CSV, and estimates are complexity points. | Ask only for what the chain needs. A tracker with no link column should yield Unknown for chain claims; today the demo fails the run when `depends_on` is missing. Per-claim Unknown is planned, not in the demo. |
| **Zero is a lower bound, not a measurement** | Treating a missing duration as 0 can create a chain that a real duration would make longer, never shorter. | Mark every assumed 0 in the receipt. Never use an assumed 0 to support a date. |
| **Rules can manufacture a verdict** | Dropping a buffer or a freeze can remove a real refutation, or create one. | Typed templates and read-back are in the demo. The link preview and the verdict with and without each rule are planned, not in the demo. |
| **Estimates are opinions** | A minimum duration is someone's belief. | Recording who gave each duration is planned. Later, re-run against the team's own history and show both. |
| **Calendars change the answer** | Calendar days, working days, holidays and part-time people all move a date. | Calendar mode is explicit, switchable, and printed in the report. Default is open decision D8. |
| **The checker is unproved code** | Lean covers the chain rule, not the parser or the JavaScript. | Differential tests and a brute-force oracle are planned; the trusted-base statement on the receipt is planned too. |
| **Capacity is out of scope** | Shared people can make a sound chain answer incomplete. | v1 has no capacity limits. Capacity, release windows and combined repairs are Z3 work, after the checker is trusted. |
| **No contradiction is not a green light** | The tool is silent about a date it cannot attack. | The wording is fixed; the weekly watch (planned) carries the assumptions forward. |
| **The market claim** | "Found none" is a scan result. | Say "we could not find it". |

Export facts behind the thin-data row. Reviewer-reported, not re-verified here:

- Jira Cloud's asynchronous CSV export supports up to 10,000 work items
  ([Atlassian](https://support.atlassian.com/jira/kb/export-over-10-000-work-items-in-jira-cloud)).
- GitHub Projects exports TSV
  ([GitHub](https://docs.github.com/en/issues/planning-and-tracking-with-projects/managing-your-project/exporting-your-projects-data)).
- Linear caps member view exports at 250 issues, and its CSV carries no
  dependency relations ([Linear](https://linear.app/docs/exporting-data)).
- A Trello card can be complete with no due date.

Every export cap is a coverage fact. A truncated export says so on the receipt
(planned, not in the demo).

Wording rule, from `CONTRIBUTING.md:18-19` ("No claims of proof"): the tool may
say *"cannot be true given the facts and rules you supplied"*. It may not say
*"this project will miss its date"*. If the owner accepts checked refutations
as a stronger form of "what the tool checks", `CONTRIBUTING.md` needs one
clarifying sentence, as a separate change.

## Plan

```text
  1. repair + demo v2   2. blind retro    3. machine-checked   4. usable tool   5. 1.0
  checker fixes    ──►  ten milestones ──► oracle, calendar ──► CLI, page,   ──► docs,
  report regenerated    gate: ≥2 early      Lean theorem        weekly watch     worked
  gate: fails closed    0 false, ≥60%       differential        trials           example
```

All durations are **estimates for agent-built work**, not measurements. The
Lean step has the widest error bar.

**Done in the spike:**

- The check registry and the extension path for AI agents (`truth checks new`,
  `truth checks validate`).
- The `truth` CLI, the change log and `report.changes`, with 20 runs of history.
- Extensions sandboxed in a Node child process with `--permission`, an empty
  environment, a heap cap, an output cap and a timeout.
- The read-only dashboard: Dates and Checks & Rules, the date detail page, the
  Trust & audit drawer and "Ask agent" requests.
- A first-visit review, with all 12 findings fixed.

**Next steps beyond the current plan:**

- Restrict network access for extensions.
- Write history snapshot names that are valid on Windows (no ":").
- A demo row that triggers a signal, so the Warnings list is shown with data.
- Show "Earliest-date math" in the engine report, not only in the dashboard.
- The Lean proof that `lower_bound_chain` is sound. Still planned, not built.

### Step 1 (now) — Repair the checker, re-run the demo

Why first: draft 5's gate failed. The report failed open, the summary text was
constant, a reviewer reproduced a false accepted certificate, and the checker
shared date code with the engine. A tool whose checker can fail open has no
product, no matter how good its arithmetic is.

- Checker owns its calendar, its parser and its chain rules. Step 1 breaks
  every import from the engine; F4 in the track above adds the full separate
  arithmetic and its tests.
- Every displayed verdict comes from the checker. Rejection shows "could not be
  verified" and the reason.
- Report text is generated. No constant claim sentence. The report is
  regenerated by the run, not edited by hand.
- Done items and stale blocks are corrected and tested, with the reviewer's
  reproduction as a regression case.
- Labels retired: "PROVED POSSIBLE", "POSSIBLE ONLY IF OPTIMISTIC",
  "IMPOSSIBLE EVEN IN BEST CASE". They become "no contradiction found" and
  "cannot be true".
- "Move the date" and "cut the estimate" leave the option list.
- The demo becomes the worked example for the chain and the attribution, on the
  same fictional data. The printable receipt follows in Step 4.

**Gate.** Each tampered certificate produces "could not be verified", not a
verdict. An independent reviewer cannot get a false certificate accepted. No
claim text in the report is constant across runs. An engine bug injected on
purpose weakens the output and never strengthens it.

Estimate: 1 week.

### Step 2 — Blind retro-check. The decision gate

Ten past milestones, five of them on time, prepared blind, on the data that
existed at the time. Measures and gate: see "Validation".

If the gate fails, stop and write down why. Archive the spike.

Estimate: 2 weeks, including finding and preparing the data.

### Step 3 — The machine-checked core

F2 through F7 from the table above: brute-force oracle, the
no-coexistence property, the checker's own calendar, the calendar decision, the
Lean theorem, differential tests.

**Gate.** Oracle agreement on generated small plans. The property holds on
10,000 generated plans and stays in CI. The Lean theorem is kernel-checked with
a reviewed statement. Differential runs show no unexplained disagreement.

Estimate: 3–5 weeks. Widest error bar in the plan.

### Step 4 — The usable tool

- The CLI exists in the spike. Extend it to real exports: CSV and TSV/JSON
  readers, alias table, column picker, coverage report, duplicate-ID
  rejection.
- The date question end to end, with attribution and receipts.
- Typed rule templates with read-back and link preview.
- Weekly watch on stored assumptions.
- Local read-only page: load a report, verdicts, one-click proof, receipt. No
  network calls.
- Agent guide (`AGENTS.md`) is in the spike. Test it with other agents: the
  agent reads the export through its own connector, runs the CLI and explains
  the verdict. It never decides one.
- Use it on your own programme every week. Nothing ships before it is used.

**Gate.** Four consecutive weekly runs with no false "cannot be true". Three
outside managers, their own data, their machine, 15 minutes each: at least two
reach a verdict they trust and would act on.

Estimate: 4–6 weeks.

### Step 5 — Public 1.0

- Documentation that states the claim and the limits in one place.
- The Lumen data checked in as the worked example, with its receipts.
- Published claims: checked refutations, what the checker covers, what the
  trusted base is, what is unproved.
- Contribution guide updated with the fail-closed rule.

Estimate: 2 weeks.

### After 1.0 — on request

- Capacity limits and shared people (Z3).
- Release windows and combined repairs (Z3).
- Estimate challenge from the team's own history.
- The status-report check from draft 4, if anyone asks for it twice.
- Live tracker readers instead of exports.

## Council round 2

Six objections, plus the two recorded disagreements.

| Objection | Answer in draft 6 |
| --- | --- |
| "Z3 is decoration. The demo's proofs are graph passes." | Agreed, and removed from the critical path. v1 is a graph pass with an independent checker. Z3 waits for capacity, release windows and combined repairs. |
| "The inputs do not exist. Trackers hold no remaining-duration ranges; Linear gives complexity points." | The question was changed to fit the data. Dates, links and blocks are needed; durations are optional; a missing duration is a valid 0 in a refutation. |
| "The verdict can be manufactured by the rules." | Rules are typed and attributed. Previewing a rule with and without it, and printing both in the receipt, is planned, not in the demo. The worked example shows the arithmetic; computing it per rule is planned. The Lumen case is concrete: both rules together produce the 3-day miss; either alone leaves the date uncontradicted. |
| "The output misled, and the checker was broken." | The labels are retired, the options are split, and Step 1 is the repair, with the reviewer's false certificate as a regression test. |
| "PROVED POSSIBLE reads as a commitment." | The word is gone from date claims. The strong output is the refutation only. |
| "Formal verification is oversold, because the JavaScript stays unproved." | The theorem is one narrow statement about chains. The trusted base will be printed on every receipt, and the JavaScript gap is named rather than hidden. |

Disagreements, recorded rather than smoothed over:

- **Lean: defer or keep.** One reviewer wanted Lean dropped from the plan
  until the product had users. The owner keeps it, scoped to one theorem,
  after the checker is hardened and after the retro-check passes. Order:
  correctness first, proof second, and no proof claimed before it exists.
- **Which question comes first.** The council did not agree that the date
  question should lead. Draft 6 leads with it, because it is the only question
  whose data trackers already keep and whose answer can be checked against a
  chain. The cross-team case turns out to be the same question, and the
  status-report check from draft 4 is deferred rather than dropped, so nothing
  is lost by starting here.
- **The framing itself.** One reviewer opposed draft 5 as framed, mainly
  because of the solver-first framing and the misleading output. Draft 6
  removes both, so that objection is answered by deletion rather than by
  argument.

### Corrections carried from the review

- Jira Cloud's asynchronous CSV export goes to 10,000 items, not 1,000
  ([Atlassian](https://support.atlassian.com/jira/kb/export-over-10-000-work-items-in-jira-cloud)).
- GitHub Projects exports TSV
  ([GitHub](https://docs.github.com/en/issues/planning-and-tracking-with-projects/managing-your-project/exporting-your-projects-data)).
- Removed: the working-day example that the demo cannot produce. v1's example
  is calendar days, and the working-day mode is a decision, not a result.
- Removed: "three false claims" as a description of the demo data. The demo
  has four claims, and the status-report check is not in the demo.
- Removed: the mismatch between the proposal's verdict names and the demo's
  labels. One set of names, in one table.

## What happens to the current repo

| Asset | Action |
| --- | --- |
| `src/review.js` evidence-quality and health-floor ideas | **Keep the ideas**, rewrite against the new pipeline if the report check returns |
| `src/timeline-diff.js` | **Keep; fix** duplicate-ID handling (`17-18`). Row order must not hide a date change |
| `spikes/lumen-feasibility/` | **Keep the data and the chain**; replace the checker and regenerate the report |
| `apps/demo` static page and `pages.yml` | **Reuse** the hosting setup for the local page |
| `StatusArtifact` JSON as user input | **Drop** |
| Suite lock, sibling coupling, cross-repo CI | **Drop** |
| capture-truth, timeline-truth, program-truth, project-toolkit | **Freeze** |
| `docs/research/lean-formal-validation.md` | **Keep**. Its Cedar pattern and claims section are the template for Step 3 |
| Release provenance | **Keep as is** |

## Decisions

State column: **taken** means the owner already decided this direction;
**open** means a real choice remains.

| # | Decision | State | Why |
| --- | --- | --- | --- |
| D1 | v1 question: which committed dates cannot all be true | taken | It fits the data trackers keep, and it has a strong answer. |
| D2 | Strong claims are refutations only; "no contradiction found" is never a commitment | taken | The only claim the tool can defend. |
| D3 | Fail closed: every verdict comes from checker acceptance | taken | Draft 5's report is the counter-example. |
| D4 | Rules as typed templates with read-back, link preview and attribution | taken | Rules decide verdicts, so they must be visible and switchable. |
| D5 | A missing duration is 0 inside a refutation chain; a missing link is Unknown | taken | Sound in one direction only, which is the direction that matters. |
| D6 | The plan is: repair, blind retro-check, machine-checked core, usable tool, 1.0 | taken | Validation before proof, proof before polish. |
| D7 | Validation gate: ≥2 early contradictions, 0 false accusations, ≥60% decidable, <15 min median | taken | Zero false accusations is the trust condition. |
| D8 | Default calendar: working days or plain calendar days | **open** | Working days is what teams mean. Calendar days is what the demo measured. Pick one default and make the other a switch — but pick one before Step 4. |
| D9 | Weekly watch ships in the first usable version | taken | The alert is worth more than the one-off verdict. |
| D10 | Lean scope: one theorem about chains, after hardening | taken | Bounded, reviewable, and honest about what it covers. |
| D11 | Fix the `timelineDiff` duplicate-ID bug now | **open** | A verified bug in shipped code. Small, standalone, independent of this plan. |

## Open questions

- **Calendar default (D8).** Working days match how teams talk; calendar days
  match how the demo measured. Which one ships as the default?
- **Who confirms a rule.** One person named in the receipt, or the whole team
  in a planning session? The receipt needs one name, and one name can be
  wrong.
- **What counts as "actionable" in the validation gate.** A contradiction the
  team could have acted on, or one they actually acted on? The first is
  measurable, the second is the real test.
- **Publish the market scan with 1.0?** It makes "we could not find it"
  checkable, and it dates quickly.
