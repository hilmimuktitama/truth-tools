# Agent interface contract

Status: design contract for the spike. Date: 2026-12-14.

## Roles

| Who | Does | Through |
| --- | --- | --- |
| AI agent | Drives the tool: edits config, rules, checks; runs it; explains results | Files + `truth` CLI (JSON output) |
| Human | Understands what is going on and what changed, and why; decides | Dashboard (read-only) |

The dashboard never edits config. Where a human wants a change, the dashboard
offers a short copyable request for their agent.

## Everything is a file

| What | File | Validated by |
| --- | --- | --- |
| Calendar, rules, labels, checks, extensions | `truth.config.json` | `truth.config.schema.json` (referenced via `$schema`) |
| Added checks | `src/checks/extensions/<id>.js` | `truth checks validate` |
| Inputs | `data/*` | engine parser + independent checker |
| Change history | `truth.changelog.jsonl` | append-only, one JSON object per line |
| Results | `out/report.json`, `out/report.md`, `out/history/*.json` | report schema |

An agent may edit `truth.config.json` directly. The CLI is the safer path:
it validates before writing and records a reason.

## CLI (`npm run truth -- <command>` or `node bin/truth.js <command>`)

All commands accept `--json` (machine output on stdout) and `--actor <name>`
(default: env `TRUTH_ACTOR`, else `agent`). Exit codes: 0 ok, 1 rejected
(validation errors listed), 2 usage error.

| Command | Effect |
| --- | --- |
| `run` | Analyse, write report + markdown, snapshot to `out/history/` (keep last 20) |
| `status` | Summary counts, failed nodes, signals |
| `explain <finding-id>` | Chain, rules used, attribution, options |
| `schema` | Print the config JSON Schema |
| `config get [path]` | Read a value (dot/bracket path, e.g. `rules[R-QA].params.days`) |
| `config set <path> <json> --reason "<text>"` | Validate whole config, write atomically, log |
| `config unset <path> --reason "<text>"` | Same, removing a key |
| `rules list` / `rules add <json>` / `rules update <id> <json>` / `rules remove <id>` | Rule edits; add/update/remove need `--reason` |
| `checks list` / `checks enable <id>` / `checks disable <id>` | Toggle core switches or extensions; needs `--reason` |
| `checks new <id> [--signal]` / `checks validate` | Same as `check:new` / `check:validate` |
| `history [--limit n]` | Changelog entries, newest first |

A write without `--reason` is rejected. A write that fails schema or semantic
validation changes nothing.

## Changelog entry (`truth.changelog.jsonl`)

```json
{ "ts": "2026-12-14T09:12:03Z", "actor": "agent", "source": "cli",
  "command": "config set", "path": "rules[R-QA].params.days",
  "before": 3, "after": 2, "reason": "QA team confirmed a 2-day handoff",
  "config_sha256": "…" }
```

Direct edits: on `run`, if the config hash differs from the last logged
`config_sha256`, the engine appends an entry with `source: "direct-edit"`,
the changed paths with before/after (from the previous run's snapshot), and
`reason: null`. The dashboard flags these as "changed without a reason".

## Report addition: `changes` (compared with the previous run)

```json
"changes": {
  "previous_run": { "generated_at": "…", "snapshot": "out/history/….json" },
  "config": [ { "path": "rules[R-QA].params.days", "before": 3, "after": 2,
                "reason": "QA team confirmed a 2-day handoff", "actor": "agent",
                "ts": "…", "source": "cli" } ],
  "inputs": [ { "file": "data/lumen-export.csv", "before_sha256": "…", "after_sha256": "…" } ],
  "verdicts": [ { "finding_id": "C4-MOBILE-PAYMENTS", "before": "contradiction",
                  "after": "no_contradiction_found", "misses_before": 3, "misses_after": null } ]
}
```

`previous_run` is `null` on the first run; the arrays are then empty.
Verdict values: `contradiction`, `below_threshold`, `no_contradiction_found`,
`unknown`, `check_failed`, `absent`.

## Dashboard duties (read-only)

1. What is wrong now (findings, failed checks, signals).
2. What changed since the last run, who changed it and why, and what it did to
   the verdicts. Changes without a reason are flagged.
3. How each check and rule is set (read-only view of config and pipeline).
4. A copyable request to the human's agent for any change the human wants.
