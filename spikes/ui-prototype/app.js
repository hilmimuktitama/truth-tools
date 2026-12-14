/* Truth Tools — Read-only visual dashboard (vanilla JS, zero dependencies) */
(function () {
  "use strict";

  const EMBEDDED_SAMPLE_REPORT = {
  "schema": "truth-report/v2",
  "meta": {
    "today": "2026-12-14",
    "generated_at": "2026-12-14T09:15:00Z",
    "calendar": {
      "mode": "calendar",
      "weekend": [
        6,
        0
      ],
      "holidays": [
        "2026-12-25"
      ]
    },
    "inputs": [
      {
        "path": "truth.config.json",
        "sha256": "12f54c931643b89816ed749f5d3aaa04b88805144adb4e3638e0cf49c22a316d"
      },
      {
        "path": "data/claims.json",
        "sha256": "98fd92edab6673a2f80c93510e56b081c0797432dbb482e06817bdeb35a5a27d"
      },
      {
        "path": "data/lumen-export.csv",
        "sha256": "ebf4ce59c75d5ed163899faae0aff931be70ec3d833ec21f63231be6cc5fcda1"
      }
    ],
    "checker": {
      "name": "Lumen chain checker",
      "version": "2.0",
      "independent": true
    },
    "lean": {
      "status": "planned",
      "theorem": "An accepted refutation chain is a lower bound on every legal schedule."
    },
    "labels": {
      "contradiction": "Cannot be true",
      "no_contradiction_found": "No contradiction found",
      "unknown": "Unknown",
      "check_failed": "Could not be verified"
    },
    "checks": {
      "date_contradiction": true,
      "deadline_claim": true,
      "cross_team": true
    }
  },
  "summary": {
    "contradictions": 3,
    "unknown": 1,
    "check_failed": 1,
    "no_contradiction_found": 1,
    "items_checked": 5,
    "signals": 3
  },
  "findings": [
    {
      "id": "C1-LAUNCH",
      "check_id": "deadline_claims",
      "trust": "core_verified",
      "kind": "deadline_claim",
      "check_kind": "deadline_claim",
      "status": "checked",
      "headline": "Launch (LUM-130) cannot finish by Jan 20 — earliest possible is Jan 23 (3 days late)",
      "subject": {
        "item": "LUM-130",
        "title": "Launch: Lumen general availability",
        "team": "Platform",
        "committed_date": "2027-01-20",
        "source": "status_report"
      },
      "misses_by_days": 3,
      "earliest_possible": "2027-01-23",
      "chain": [
        {
          "step": 1,
          "item": "LUM-141",
          "title": "Payments licensing sandbox access",
          "fact_type": "hard_fact",
          "detail": "Blocked until Jan 4, 2027 (waiting on external licensing sandbox approval)",
          "days": 21,
          "date": "2027-01-04"
        },
        {
          "step": 2,
          "item": "LUM-141",
          "title": "Payments licensing sandbox access",
          "fact_type": "estimate",
          "detail": "Minimum work duration: 6 days (team's optimistic estimate)",
          "days": 6,
          "date": "2027-01-10"
        },
        {
          "step": 3,
          "item": "LUM-142",
          "title": "3-day handoff buffer",
          "fact_type": "rule",
          "detail": "R-QA adds a 3-day handoff buffer after LUM-141",
          "days": 3,
          "date": "2027-01-13",
          "rule_id": "R-QA",
          "edge": {
            "from": "LUM-141",
            "to": "LUM-142"
          }
        },
        {
          "step": 4,
          "item": "LUM-142",
          "title": "License-backed settlement service",
          "fact_type": "estimate",
          "detail": "Minimum work duration: 5 days (team's optimistic estimate)",
          "days": 5,
          "date": "2027-01-18"
        },
        {
          "step": 5,
          "item": "LUM-130",
          "title": "5-day code freeze before launch",
          "fact_type": "rule",
          "detail": "R-FREEZE adds a 5-day code freeze after LUM-142",
          "days": 5,
          "date": "2027-01-23",
          "rule_id": "R-FREEZE",
          "edge": {
            "from": "LUM-142",
            "to": "LUM-130"
          }
        },
        {
          "step": 6,
          "item": "LUM-130",
          "title": "Launch: Lumen general availability",
          "fact_type": "hard_fact",
          "detail": "Launch milestone (0-day gate)",
          "days": 0,
          "date": "2027-01-23"
        }
      ],
      "attribution": {
        "hard_fact_days": 21,
        "rule_days": 8,
        "estimate_days": 11
      },
      "options": {
        "decide_now": [
          {
            "text": "Shorten the pre-launch code freeze (R-FREEZE) from 5 days to 2 days",
            "kind": "rule",
            "effect": {
              "new_earliest": "2027-01-20",
              "meets_commitment": true
            }
          },
          {
            "text": "Waive the 3-day QA handoff buffer (R-QA) between LUM-141 and LUM-142",
            "kind": "rule",
            "effect": {
              "new_earliest": "2027-01-20",
              "meets_commitment": true
            }
          },
          {
            "text": "Unblock LUM-141 by Jan 1 instead of Jan 4",
            "kind": "unblock",
            "effect": {
              "new_earliest": "2027-01-20",
              "meets_commitment": true
            }
          },
          {
            "text": "Reduce the scope of LUM-141 to cut at least 3 days of work",
            "kind": "descope",
            "effect": {
              "new_earliest": "2027-01-20",
              "meets_commitment": true
            }
          }
        ],
        "replan": [
          {
            "text": "Move launch target (LUM-130) to earliest date allowed by current numbers",
            "date": "2027-01-23"
          },
          {
            "text": "Remove LUM-130's dependency on LUM-142 if the work can proceed separately",
            "kind": "remove_dependency",
            "effect": {
              "new_earliest": "2027-01-20",
              "meets_commitment": true
            }
          }
        ]
      },
      "unknowns": [],
      "checker": {
        "accepted": true,
        "errors": [],
        "checks": [
          "Re-parsed raw CSV rows from data/lumen-export.csv independently",
          "Verified LUM-141 blocked-until date = 2027-01-04 (day 21 from today)",
          "Verified dependency links LUM-141 -> LUM-142 -> LUM-130 exist in raw export",
          "Verified optimistic durations: LUM-141 = 6d, LUM-142 = 5d, LUM-130 = 0d",
          "Verified confirmed team rules: R-QA (+3d) and R-FREEZE (+5d)",
          "Verified chain total = 40 days (2027-01-23) > committed 37 days (2027-01-20); misses by 3 days"
        ]
      }
    },
    {
      "id": "tracker:LUM-130",
      "check_id": "tracker_dates",
      "trust": "core_verified",
      "kind": "date_contradiction",
      "check_kind": "date_contradiction",
      "status": "checked",
      "headline": "Launch (LUM-130) cannot finish by Jan 20 — earliest possible is Jan 23 (3 days late)",
      "subject": {
        "item": "LUM-130",
        "title": "Launch: Lumen general availability",
        "team": "Platform",
        "committed_date": "2027-01-20",
        "source": "tracker"
      },
      "misses_by_days": 3,
      "earliest_possible": "2027-01-23",
      "chain": [
        {
          "step": 1,
          "item": "LUM-141",
          "title": "Payments licensing sandbox access",
          "fact_type": "hard_fact",
          "detail": "Blocked until Jan 4, 2027 (waiting on external licensing sandbox approval)",
          "days": 21,
          "date": "2027-01-04"
        },
        {
          "step": 2,
          "item": "LUM-141",
          "title": "Payments licensing sandbox access",
          "fact_type": "estimate",
          "detail": "Minimum work duration: 6 days (team's optimistic estimate)",
          "days": 6,
          "date": "2027-01-10"
        },
        {
          "step": 3,
          "item": "LUM-142",
          "title": "3-day handoff buffer",
          "fact_type": "rule",
          "detail": "R-QA adds a 3-day handoff buffer after LUM-141",
          "days": 3,
          "date": "2027-01-13",
          "rule_id": "R-QA",
          "edge": {
            "from": "LUM-141",
            "to": "LUM-142"
          }
        },
        {
          "step": 4,
          "item": "LUM-142",
          "title": "License-backed settlement service",
          "fact_type": "estimate",
          "detail": "Minimum work duration: 5 days (team's optimistic estimate)",
          "days": 5,
          "date": "2027-01-18"
        },
        {
          "step": 5,
          "item": "LUM-130",
          "title": "5-day code freeze before launch",
          "fact_type": "rule",
          "detail": "R-FREEZE adds a 5-day code freeze after LUM-142",
          "days": 5,
          "date": "2027-01-23",
          "rule_id": "R-FREEZE",
          "edge": {
            "from": "LUM-142",
            "to": "LUM-130"
          }
        },
        {
          "step": 6,
          "item": "LUM-130",
          "title": "Launch: Lumen general availability",
          "fact_type": "hard_fact",
          "detail": "Launch milestone (0-day gate)",
          "days": 0,
          "date": "2027-01-23"
        }
      ],
      "attribution": {
        "hard_fact_days": 21,
        "rule_days": 8,
        "estimate_days": 11
      },
      "options": {
        "decide_now": [
          {
            "text": "Shorten the pre-launch code freeze (R-FREEZE) from 5 days to 2 days",
            "kind": "rule",
            "effect": {
              "new_earliest": "2027-01-20",
              "meets_commitment": true
            }
          },
          {
            "text": "Waive the 3-day QA handoff buffer (R-QA) between LUM-141 and LUM-142",
            "kind": "rule",
            "effect": {
              "new_earliest": "2027-01-20",
              "meets_commitment": true
            }
          },
          {
            "text": "Unblock LUM-141 by Jan 1 instead of Jan 4",
            "kind": "unblock",
            "effect": {
              "new_earliest": "2027-01-20",
              "meets_commitment": true
            }
          },
          {
            "text": "Reduce the scope of LUM-141 to cut at least 3 days of work",
            "kind": "descope",
            "effect": {
              "new_earliest": "2027-01-20",
              "meets_commitment": true
            }
          }
        ],
        "replan": [
          {
            "text": "Move launch target (LUM-130) to earliest date allowed by current numbers",
            "date": "2027-01-23"
          },
          {
            "text": "Remove LUM-130's dependency on LUM-142 if the work can proceed separately",
            "kind": "remove_dependency",
            "effect": {
              "new_earliest": "2027-01-20",
              "meets_commitment": true
            }
          }
        ]
      },
      "unknowns": [],
      "checker": {
        "accepted": true,
        "errors": [],
        "checks": [
          "Re-parsed raw CSV rows from data/lumen-export.csv independently",
          "Verified LUM-130 planned end = 2027-01-20 (day 37 from today)",
          "Verified chain total = 40 days (2027-01-23) > committed 37 days (2027-01-20); misses by 3 days"
        ]
      }
    },
    {
      "id": "C4-MOBILE-PAYMENTS",
      "check_id": "cross_team",
      "trust": "core_verified",
      "kind": "cross_team",
      "check_kind": "cross_team",
      "status": "checked",
      "headline": "Cross-team mismatch: Mobile needs Payments API (LUM-112) by Jan 10, earliest is Jan 13",
      "subject": {
        "item": "LUM-112",
        "title": "Payments API implementation (needed by Mobile)",
        "team": "Mobile <- Payments",
        "committed_date": "2027-01-10",
        "source": "status_report",
        "consumer": "LUM-121",
        "consumer_team": "Mobile"
      },
      "misses_by_days": 3,
      "earliest_possible": "2027-01-13",
      "chain": [
        {
          "step": 1,
          "item": "LUM-111",
          "title": "Payments API contract freeze",
          "fact_type": "hard_fact",
          "detail": "Blocked until Dec 31, 2026 (partner schema sign-off)",
          "days": 17,
          "date": "2026-12-31"
        },
        {
          "step": 2,
          "item": "LUM-111",
          "title": "Payments API contract freeze",
          "fact_type": "estimate",
          "detail": "Minimum work duration: 4 days (Payments optimistic estimate)",
          "days": 4,
          "date": "2027-01-04"
        },
        {
          "step": 3,
          "item": "LUM-112",
          "title": "3-day handoff buffer",
          "fact_type": "rule",
          "detail": "R-QA adds a 3-day handoff buffer after LUM-111",
          "days": 3,
          "date": "2027-01-07",
          "rule_id": "R-QA",
          "edge": {
            "from": "LUM-111",
            "to": "LUM-112"
          }
        },
        {
          "step": 4,
          "item": "LUM-112",
          "title": "Payments API implementation",
          "fact_type": "estimate",
          "detail": "Minimum work duration: 6 days (Payments optimistic estimate)",
          "days": 6,
          "date": "2027-01-13"
        },
        {
          "step": 5,
          "item": "LUM-113",
          "title": "Payments API smoke check",
          "fact_type": "unknown_as_zero",
          "detail": "No duration entered — counted as 0 days so the real finish can only be later",
          "days": 0,
          "date": "2027-01-13"
        }
      ],
      "attribution": {
        "hard_fact_days": 17,
        "rule_days": 3,
        "estimate_days": 10
      },
      "options": {
        "decide_now": [
          {
            "text": "Waive the 3-day QA handoff buffer (R-QA) between LUM-111 and LUM-112",
            "kind": "rule",
            "effect": {
              "new_earliest": "2027-01-10",
              "meets_commitment": true
            }
          },
          {
            "text": "Unblock LUM-111 by Dec 28 instead of Dec 31",
            "kind": "unblock",
            "effect": {
              "new_earliest": "2027-01-10",
              "meets_commitment": true
            }
          }
        ],
        "replan": [
          {
            "text": "Update Mobile's needed-by date for LUM-112 to earliest possible finish",
            "date": "2027-01-13"
          },
          {
            "text": "Align Mobile plan to Payments' own committed date for LUM-112",
            "date": "2027-01-15"
          },
          {
            "text": "Remove LUM-112's dependency on LUM-111 if Mobile can integrate against a frozen mock contract",
            "kind": "remove_dependency",
            "effect": {
              "new_earliest": "2027-01-10",
              "meets_commitment": true
            }
          }
        ]
      },
      "unknowns": [],
      "checker": {
        "accepted": true,
        "errors": [],
        "checks": [
          "Re-parsed both team exports independently",
          "Verified Mobile consumer needed-by date = 2027-01-10 (day 27)",
          "Verified LUM-111 blocked-until = 2026-12-31 (day 17)",
          "Verified LUM-111 (4d) -> R-QA (+3d) -> LUM-112 (6d) -> LUM-113 (missing, counted as 0d)",
          "Verified chain total = 30 days (2027-01-13) > needed-by 27 days (2027-01-10); misses by 3 days"
        ]
      }
    },
    {
      "id": "F-LUM-118",
      "check_id": "deadline_claims",
      "trust": "core_verified",
      "kind": "deadline_claim",
      "status": "check_failed",
      "headline": "Could not be verified — Payments GA candidate cut (LUM-118) by Jan 14",
      "subject": {
        "item": "LUM-118",
        "title": "Payments GA candidate cut",
        "team": "Payments",
        "committed_date": "2027-01-14",
        "source": "data/status-report.md (line 8)"
      },
      "misses_by_days": null,
      "earliest_possible": null,
      "chain": [],
      "attribution": {
        "hard_fact_days": 0,
        "rule_days": 0,
        "estimate_days": 0
      },
      "options": {
        "decide_now": [
          {
            "text": "Remove or merge the duplicate row for LUM-115 in data/payments-export.csv (lines 14 and 29)",
            "kind": "data_fix",
            "effect": "Allows the independent checker to verify LUM-118 cleanly on the next run"
          }
        ],
        "replan": [
          {
            "text": "Do not report LUM-118 as green or red in steering until the duplicate row is fixed",
            "date": "2027-01-14"
          }
        ]
      },
      "unknowns": [],
      "checker": {
        "accepted": false,
        "errors": [
          "Duplicate item ID LUM-115 found in data/payments-export.csv (row 14 lists 4 days; row 29 lists 7 days).",
          "Independent checker refused to accept any result touching LUM-115 because row order could hide a contradiction."
        ],
        "checks": [
          "Raw CSV parsed independently",
          "FAILED: Unique item ID check rejected duplicate LUM-115",
          "Verdict withheld — shown as 'Could not be verified'"
        ]
      }
    },
    {
      "id": "F-LUM-119",
      "check_id": "deadline_claims",
      "trust": "core_verified",
      "kind": "unknown",
      "status": "unknown",
      "headline": "Needs more info — EU compliance audit sign-off (LUM-119) by Jan 18",
      "subject": {
        "item": "LUM-119",
        "title": "EU compliance audit sign-off",
        "team": "Platform",
        "committed_date": "2027-01-18",
        "source": "data/status-report.md (line 11)"
      },
      "misses_by_days": null,
      "earliest_possible": null,
      "chain": [],
      "attribution": {
        "hard_fact_days": 0,
        "rule_days": 0,
        "estimate_days": 0
      },
      "options": {
        "decide_now": [
          {
            "text": "Ask Legal owner for an earliest unblock date on LUM-119 and export their prerequisite tasks",
            "kind": "gather_fact",
            "effect": "Unlocks a verified check for Jan 18"
          }
        ],
        "replan": [
          {
            "text": "Label LUM-119 (Jan 18) as 'Unverified — waiting on Legal dates' in the status update",
            "date": "2027-01-18"
          }
        ]
      },
      "unknowns": [
        {
          "item": "LUM-119",
          "field": "blocked_until",
          "why_needed": "Item status says 'Waiting on Legal review', but no unblock date is filled in."
        },
        {
          "item": "LUM-119",
          "field": "dependencies",
          "why_needed": "Legal team's tracker export was not included, so upstream prerequisites cannot be checked."
        }
      ],
      "checker": {
        "accepted": true,
        "errors": [],
        "checks": [
          "Confirmed LUM-119 has a target date (2027-01-18)",
          "Found 2 missing required facts on its dependency chain",
          "Reported as 'Needs more info' — missing facts are never treated as a pass"
        ]
      }
    },
    {
      "id": "F-LUM-120",
      "check_id": "tracker_dates",
      "trust": "core_verified",
      "kind": "no_contradiction_found",
      "status": "checked",
      "headline": "No contradiction found — Mobile v3.0 feature complete (LUM-120) by Feb 20",
      "subject": {
        "item": "LUM-120",
        "title": "Mobile v3.0 feature complete",
        "team": "Mobile",
        "committed_date": "2027-02-20",
        "source": "data/lumen-export.csv"
      },
      "misses_by_days": 0,
      "earliest_possible": "2027-01-26",
      "chain": [
        {
          "step": 1,
          "item": "LUM-111",
          "title": "Payments API contract freeze",
          "fact_type": "hard_fact",
          "detail": "Blocked until Dec 31, 2026",
          "days": 17,
          "date": "2026-12-31"
        },
        {
          "step": 2,
          "item": "LUM-111",
          "title": "Payments API contract freeze",
          "fact_type": "estimate",
          "detail": "Minimum work duration: 4 days",
          "days": 4,
          "date": "2027-01-04"
        },
        {
          "step": 3,
          "item": "LUM-112",
          "title": "3-day handoff buffer",
          "fact_type": "rule",
          "detail": "R-QA adds a 3-day handoff buffer after LUM-111",
          "days": 3,
          "date": "2027-01-07",
          "rule_id": "R-QA",
          "edge": {
            "from": "LUM-111",
            "to": "LUM-112"
          }
        },
        {
          "step": 4,
          "item": "LUM-112",
          "title": "Payments API implementation",
          "fact_type": "estimate",
          "detail": "Minimum work duration: 6 days",
          "days": 6,
          "date": "2027-01-13"
        },
        {
          "step": 5,
          "item": "LUM-121",
          "title": "3-day handoff buffer",
          "fact_type": "rule",
          "detail": "R-QA adds a 3-day handoff buffer after LUM-112",
          "days": 3,
          "date": "2027-01-16",
          "rule_id": "R-QA",
          "edge": {
            "from": "LUM-112",
            "to": "LUM-121"
          }
        },
        {
          "step": 6,
          "item": "LUM-121",
          "title": "Mobile checkout integration",
          "fact_type": "estimate",
          "detail": "Minimum work duration: 5 days",
          "days": 5,
          "date": "2027-01-21"
        },
        {
          "step": 7,
          "item": "LUM-122",
          "title": "3-day handoff buffer",
          "fact_type": "rule",
          "detail": "R-QA adds a 3-day handoff buffer after LUM-121",
          "days": 3,
          "date": "2027-01-24",
          "rule_id": "R-QA",
          "edge": {
            "from": "LUM-121",
            "to": "LUM-122"
          }
        },
        {
          "step": 8,
          "item": "LUM-122",
          "title": "Mobile checkout QA pass",
          "fact_type": "estimate",
          "detail": "Minimum work duration: 2 days",
          "days": 2,
          "date": "2027-01-26"
        }
      ],
      "attribution": {
        "hard_fact_days": 17,
        "rule_days": 9,
        "estimate_days": 17
      },
      "options": {
        "decide_now": [
          {
            "text": "Keep watching LUM-111's Dec 31 unblock date — any slip ripples straight into Mobile",
            "kind": "monitor",
            "effect": "Currently 25 days of headroom before Feb 20 (15 days even at worst-case estimates)"
          }
        ],
        "replan": [
          {
            "text": "No date change required right now — remember 'No contradiction found' is not a guarantee",
            "date": "2027-02-20"
          }
        ]
      },
      "unknowns": [],
      "checker": {
        "accepted": true,
        "errors": [],
        "checks": [
          "Re-parsed raw CSV rows independently",
          "Checked all 5 items in LUM-120's dependency chain and all confirmed rules",
          "Earliest finish = 2027-01-26 (day 43) <= committed 2027-02-20 (day 68)",
          "No contradiction found under current numbers (people capacity and unrecorded work are not modelled)"
        ]
      }
    }
  ],
  "rules": [
    {
      "id": "R-FREEZE",
      "template": "freeze_before",
      "params": {
        "days": 5,
        "milestone_ids": [
          "LUM-130"
        ]
      },
      "plain_english": "A 5-day code freeze applies after each direct prerequisite of LUM-130.",
      "affected_edges": [
        [
          "LUM-142",
          "LUM-130"
        ],
        [
          "LUM-150",
          "LUM-130"
        ],
        [
          "LUM-160",
          "LUM-130"
        ]
      ]
    },
    {
      "id": "R-QA",
      "template": "handoff_buffer",
      "params": {
        "days": 3,
        "applies_to": "into_non_milestones"
      },
      "plain_english": "A 3-day handoff buffer applies before a non-milestone can start after any prerequisite finishes.",
      "affected_edges": [
        [
          "LUM-111",
          "LUM-112"
        ],
        [
          "LUM-111",
          "LUM-114"
        ],
        [
          "LUM-112",
          "LUM-115"
        ],
        [
          "LUM-112",
          "LUM-121"
        ],
        [
          "LUM-121",
          "LUM-122"
        ],
        [
          "LUM-133",
          "LUM-132"
        ],
        [
          "LUM-135",
          "LUM-134"
        ],
        [
          "LUM-132",
          "LUM-136"
        ],
        [
          "LUM-132",
          "LUM-137"
        ],
        [
          "LUM-141",
          "LUM-142"
        ],
        [
          "LUM-151",
          "LUM-150"
        ],
        [
          "LUM-161",
          "LUM-160"
        ]
      ]
    }
  ],
  "coverage": {
    "items": 31,
    "with_dates": 22,
    "with_durations": 31,
    "with_dependencies": 15
  },
  "signals": [
    {
      "id": "signal:done_with_open_blocker:LUM-135",
      "check_id": "done_with_open_blocker",
      "severity": "warn",
      "subject": {
        "item": "LUM-135"
      },
      "headline": "LUM-135 is done but still marked blocked until 2027-01-04",
      "evidence": [
        {
          "source": "data/lumen-export.csv",
          "locator": "row LUM-135",
          "field": "status",
          "value": "done"
        },
        {
          "source": "data/lumen-export.csv",
          "locator": "row LUM-135",
          "field": "blocked_until_earliest",
          "value": "2027-01-04"
        }
      ],
      "trust": "signal"
    },
    {
      "id": "signal:done_with_open_blocker:LUM-151",
      "check_id": "done_with_open_blocker",
      "severity": "warn",
      "subject": {
        "item": "LUM-151"
      },
      "headline": "LUM-151 is done but still marked blocked until 2026-12-28",
      "evidence": [
        {
          "source": "data/lumen-export.csv",
          "locator": "row LUM-151",
          "field": "status",
          "value": "done"
        },
        {
          "source": "data/lumen-export.csv",
          "locator": "row LUM-151",
          "field": "blocked_until_earliest",
          "value": "2026-12-28"
        }
      ],
      "trust": "signal"
    },
    {
      "id": "signal:stale_export:export",
      "check_id": "stale_export",
      "severity": "warn",
      "subject": {
        "file": "data/lumen-export.csv"
      },
      "headline": "The tracker export is 9 days old (limit 7)",
      "evidence": [
        {
          "source": "data/lumen-export.csv",
          "locator": "file modified time",
          "field": "modified_at",
          "value": "2026-12-05T08:30:00Z"
        }
      ],
      "trust": "signal"
    }
  ],
  "pipeline": {
    "nodes": [
      {
        "id": "source.tracker_csv",
        "type": "source",
        "title": "Tracker export",
        "plain_english": "31 items read from data/lumen-export.csv",
        "defined_in": "src/data.js",
        "status": "ok",
        "stats": {
          "items": 31
        }
      },
      {
        "id": "source.status_report",
        "type": "source",
        "title": "Status report claims",
        "plain_english": "5 claims transcribed from the status report, read from data/claims.json",
        "defined_in": "src/data.js",
        "status": "ok",
        "stats": {
          "claims": 5
        }
      },
      {
        "id": "rule.R-FREEZE",
        "type": "rule",
        "title": "R-FREEZE · Code freeze",
        "plain_english": "A 5-day code freeze applies after each direct prerequisite of LUM-130.",
        "config": {
          "key": "rules[R-FREEZE]",
          "params": {
            "days": 5,
            "milestone_ids": [
              "LUM-130"
            ]
          }
        },
        "status": "ok",
        "stats": {
          "affected_edges": 3,
          "findings_using": 2
        }
      },
      {
        "id": "rule.R-QA",
        "type": "rule",
        "title": "R-QA · Handoff buffer",
        "plain_english": "A 3-day handoff buffer applies before a non-milestone can start after any prerequisite finishes.",
        "config": {
          "key": "rules[R-QA]",
          "params": {
            "days": 3,
            "applies_to": "into_non_milestones"
          }
        },
        "status": "ok",
        "stats": {
          "affected_edges": 12,
          "findings_using": 4
        }
      },
      {
        "id": "check.tracker_dates",
        "type": "check",
        "title": "Tracker due dates",
        "question": "Can each tracker due date still be met?",
        "how_it_decides": "Builds the shortest chain of blocked dates, minimum work and team rules that leads to each item with a due date. If the chain ends after the due date, the date is reported as a contradiction.",
        "reads": [
          "tracker export (CSV)",
          "team rules"
        ],
        "emits": "lower_bound_chain",
        "trust": "core_verified",
        "added_by": "core",
        "config": {
          "key": "checks.date_contradiction",
          "enabled": true,
          "params": null,
          "params_schema": null
        },
        "defined_in": "src/checks/tracker-dates.js",
        "tests": [
          "test/verdicts.test.js"
        ],
        "status": "ok",
        "error": null,
        "stats": {
          "findings": 2,
          "contradictions": 1,
          "below_threshold": 0,
          "check_failed": 0,
          "signals": 0
        }
      },
      {
        "id": "check.deadline_claims",
        "type": "check",
        "title": "Status report deadline claims",
        "question": "Can each date promised in the status report still be met?",
        "how_it_decides": "Builds the shortest chain of blocked dates, minimum work and team rules that leads to the promised item. If the chain ends after the promised date, the date is reported as a contradiction.",
        "reads": [
          "status report claims",
          "tracker export (CSV)",
          "team rules"
        ],
        "emits": "lower_bound_chain",
        "trust": "core_verified",
        "added_by": "core",
        "config": {
          "key": "checks.deadline_claim",
          "enabled": true,
          "params": null,
          "params_schema": null
        },
        "defined_in": "src/checks/deadline-claims.js",
        "tests": [
          "test/verdicts.test.js"
        ],
        "status": "ok",
        "error": null,
        "stats": {
          "findings": 3,
          "contradictions": 1,
          "below_threshold": 0,
          "check_failed": 1,
          "signals": 0
        }
      },
      {
        "id": "check.cross_team",
        "type": "check",
        "title": "Cross-team delivery claims",
        "question": "Can the providing team still deliver by the date another team needs it?",
        "how_it_decides": "Builds the shortest chain of blocked dates, minimum work and team rules that leads to the provider item. If the chain ends after the needed-by date, the delivery is reported as a contradiction.",
        "reads": [
          "status report claims",
          "tracker export (CSV)",
          "team rules"
        ],
        "emits": "lower_bound_chain",
        "trust": "core_verified",
        "added_by": "core",
        "config": {
          "key": "checks.cross_team",
          "enabled": true,
          "params": null,
          "params_schema": null
        },
        "defined_in": "src/checks/cross-team.js",
        "tests": [
          "test/verdicts.test.js"
        ],
        "status": "ok",
        "error": null,
        "stats": {
          "findings": 1,
          "contradictions": 1,
          "below_threshold": 0,
          "check_failed": 0,
          "signals": 0
        }
      },
      {
        "id": "check.done_with_open_blocker",
        "type": "check",
        "title": "Done item still blocked",
        "question": "Is any finished item still marked as blocked until a future date?",
        "how_it_decides": "Lists items whose status is done but whose blocked-until date is after today. The tracker data is probably stale. This is a signal only: it proves nothing about any commitment.",
        "reads": [
          "tracker export (CSV)"
        ],
        "emits": "signal",
        "trust": "signal",
        "added_by": "extension",
        "config": {
          "key": "checks.extensions.done_with_open_blocker",
          "enabled": true,
          "params": {},
          "params_schema": null
        },
        "defined_in": "src/checks/extensions/done_with_open_blocker.js",
        "tests": [
          "test/extensions/done_with_open_blocker.test.js"
        ],
        "status": "ok",
        "error": null,
        "stats": {
          "findings": 0,
          "contradictions": 0,
          "below_threshold": 0,
          "check_failed": 0,
          "signals": 2
        }
      },
      {
        "id": "check.stale_export",
        "type": "check",
        "title": "Stale tracker export",
        "question": "Is the tracker export older than the allowed number of days?",
        "how_it_decides": "Compares the export file modification date with today. Old data can hide changes, so this is a signal only: it proves nothing about any commitment.",
        "reads": [
          "tracker export (CSV)"
        ],
        "emits": "signal",
        "trust": "signal",
        "added_by": "extension",
        "config": {
          "key": "checks.extensions.stale_export",
          "enabled": true,
          "params": {
            "max_age_days": 7
          },
          "params_schema": {
            "type": "object",
            "additionalProperties": false,
            "properties": {
              "max_age_days": {
                "type": "integer",
                "minimum": 0,
                "maximum": 3650,
                "default": 7
              }
            }
          }
        },
        "defined_in": "src/checks/extensions/stale_export.js",
        "tests": [
          "test/extensions/stale_export.test.js"
        ],
        "status": "ok",
        "error": null,
        "stats": {
          "findings": 0,
          "contradictions": 0,
          "below_threshold": 0,
          "check_failed": 0,
          "signals": 1
        }
      },
      {
        "id": "cert.lower_bound_chain",
        "type": "certificate_kind",
        "title": "Lower-bound chain",
        "plain_english": "A chain of facts, rules and minimum work that ends after the committed date.",
        "verified_by": "verifier.independent_checker",
        "lean": "planned",
        "core": true
      },
      {
        "id": "verifier.independent_checker",
        "type": "verifier",
        "title": "Independent checker",
        "plain_english": "Re-reads the raw files with its own parser and re-checks every step.",
        "defined_in": "src/checker.js",
        "status": "ok",
        "stats": {
          "accepted": 5,
          "rejected": 1
        }
      }
    ],
    "edges": [
      {
        "from": "source.tracker_csv",
        "to": "check.tracker_dates"
      },
      {
        "from": "source.tracker_csv",
        "to": "check.deadline_claims"
      },
      {
        "from": "source.tracker_csv",
        "to": "check.cross_team"
      },
      {
        "from": "source.tracker_csv",
        "to": "check.done_with_open_blocker"
      },
      {
        "from": "source.tracker_csv",
        "to": "check.stale_export"
      },
      {
        "from": "source.status_report",
        "to": "check.deadline_claims"
      },
      {
        "from": "source.status_report",
        "to": "check.cross_team"
      },
      {
        "from": "rule.R-FREEZE",
        "to": "check.tracker_dates"
      },
      {
        "from": "rule.R-FREEZE",
        "to": "check.deadline_claims"
      },
      {
        "from": "rule.R-FREEZE",
        "to": "check.cross_team"
      },
      {
        "from": "rule.R-QA",
        "to": "check.tracker_dates"
      },
      {
        "from": "rule.R-QA",
        "to": "check.deadline_claims"
      },
      {
        "from": "rule.R-QA",
        "to": "check.cross_team"
      },
      {
        "from": "check.tracker_dates",
        "to": "cert.lower_bound_chain"
      },
      {
        "from": "check.deadline_claims",
        "to": "cert.lower_bound_chain"
      },
      {
        "from": "check.cross_team",
        "to": "cert.lower_bound_chain"
      },
      {
        "from": "cert.lower_bound_chain",
        "to": "verifier.independent_checker"
      }
    ]
  },
  "changes": {
    "previous_run": {
      "generated_at": "2026-12-13T18:30:00.000Z",
      "snapshot": "out/history/2026-12-13T18-30-00Z.json"
    },
    "config": [
      {
        "path": "rules[R-QA].params.days",
        "before": 2,
        "after": 3,
        "reason": "QA lead confirmed 3-day sign-off buffer",
        "actor": "agent",
        "ts": "2026-12-14T09:10:12.000Z",
        "source": "cli"
      },
      {
        "path": "rules[R-FREEZE].params.days",
        "before": 3,
        "after": 5,
        "reason": null,
        "actor": "unknown",
        "ts": "2026-12-14T09:14:00.000Z",
        "source": "direct-edit"
      }
    ],
    "inputs": [
      {
        "file": "data/lumen-export.csv",
        "before_sha256": "4b91e07a21c840f3b6a91d2e7c33801a94f2b5d1e8c7a0634f219b8e7d6c5a41",
        "after_sha256": "ebf4ce59c75d5ed163899faae0aff931be70ec3d833ec21f63231be6cc5fcda1"
      }
    ],
    "verdicts": [
      {
        "finding_id": "C1-LAUNCH",
        "before": "no_contradiction_found",
        "after": "contradiction",
        "misses_before": null,
        "misses_after": 3
      },
      {
        "finding_id": "F-LUM-120",
        "before": "contradiction",
        "after": "no_contradiction_found",
        "misses_before": 2,
        "misses_after": null
      }
    ]
  }
};

  const TABS = ["home", "finding", "setup"];
  const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const VM = window.TruthViewModel;

  const state = {
    report: deepClone(EMBEDDED_SAMPLE_REPORT),
    reportSource: "Project Lumen sample (offline)",
    view: "home",
    selectedId: null,
    okOpen: false,
    showAllDecide: false,
    expandedRuleLinks: new Set(),
    highlightRuleId: "",
    agentPromptDraft: "",
    overlay: null
  };

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function esc(val) {
    return String(val == null ? "" : val)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function announce(msg) {
    const el = document.getElementById("live-announcer");
    if (el) el.textContent = msg;
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.hidden = true;
    }, 2600);
    announce(msg);
  }

  async function loadInitialReport() {
    const proto = window.location.protocol;
    if (proto === "http:" || proto === "https:") {
      const candidates = [
        { url: "../lumen-feasibility/out/report.json", label: "../lumen-feasibility/out/report.json" },
        { url: "./sample-report.json", label: "sample-report.json" }
      ];
      for (let i = 0; i < candidates.length; i += 1) {
        try {
          const res = await fetch(candidates[i].url, { cache: "no-store" });
          if (res.ok) {
            const data = await res.json();
            if (data && data.schema === "truth-report/v2" && Array.isArray(data.findings)) {
              return { report: data, source: candidates[i].label };
            }
          }
        } catch (_e) {
          /* fall through */
        }
      }
    }
    return {
      report: deepClone(EMBEDDED_SAMPLE_REPORT),
      source: "Project Lumen sample (offline)"
    };
  }

  function getReportConfig() {
    const meta = (state.report && state.report.meta) || {};
    return (meta.config && typeof meta.config === "object") ? meta.config : null;
  }

  function getChecksMeta() {
    const cfg = getReportConfig();
    if (cfg && cfg.checks && typeof cfg.checks === "object") return cfg.checks;
    return (state.report && state.report.meta && state.report.meta.checks) || {};
  }

  function getMinMiss() {
    const n = getChecksMeta().min_miss_days;
    return Number.isSafeInteger(n) && n >= 1 ? n : 1;
  }

  function getPrepared() {
    return VM.prepareFindings(state.report.findings || [], getChecksMeta());
  }

  function getToday() {
    return (state.report && state.report.meta && state.report.meta.today) || "2026-12-14";
  }

  function getLabels() {
    const cfg = getReportConfig();
    const metaL = (cfg && cfg.labels) || (state.report && state.report.meta && state.report.meta.labels) || {};
    return {
      contradiction: metaL.contradiction || "Cannot be true",
      no_contradiction_found: metaL.no_contradiction_found || "No contradiction found",
      unknown: metaL.unknown || "Unknown",
      check_failed: metaL.check_failed || "Could not be verified"
    };
  }

  function noContraShortLabel() {
    const raw = getLabels().no_contradiction_found;
    if (!raw || raw === "No contradiction found") return "Not proven wrong";
    return raw + " (not proven)";
  }

  /* Honesty invariant: only checker-accepted contradictions display "Cannot be true". */
  function effectiveCategory(finding) {
    if (!finding) return "unknown";
    const cat = finding.category || VM.getFindingCategory(finding, getMinMiss());
    if (cat === "contradiction" && !VM.isAcceptedContradiction(finding, getMinMiss())) {
      return "check_failed";
    }
    return cat;
  }

  function verdictChipMeta(finding) {
    const labels = getLabels();
    const cat = effectiveCategory(finding);
    if (cat === "contradiction") {
      return {
        cat: cat,
        css: "chip-contra",
        icon: "!",
        text: finding.kind === "cross_team" ? "Cross-team · " + labels.contradiction : labels.contradiction
      };
    }
    if (cat === "check_failed") {
      return { cat: cat, css: "chip-fail", icon: "✕", text: labels.check_failed };
    }
    if (cat === "unknown") {
      return { cat: cat, css: "chip-unknown", icon: "?", text: labels.unknown === "Unknown" ? "Needs info" : labels.unknown };
    }
    if (cat === "below_threshold") {
      return { cat: cat, css: "chip-neutral", icon: "~", text: "Below threshold" };
    }
    return { cat: cat, css: "chip-neutral", icon: "○", text: noContraShortLabel() };
  }

  function renderTrustChip(tier, compact) {
    const b = VM.shortTrustBadge(tier);
    if (compact && tier === "core_verified") return "";
    return (
      '<span class="chip chip-trust-' + esc(b.tone) + '" title="' + esc(b.title) + '">' +
      '<span aria-hidden="true">' + esc(b.icon) + "</span> " + esc(b.label) +
      "</span>"
    );
  }

  function sourceBadge(f) {
    const label = VM.claimSourceLabel(f);
    return label ? '<span class="chip chip-source" title="Where this claim came from">' + esc(label) + "</span>" : "";
  }

  function askAgentButton(requestText, label) {
    return (
      '<button type="button" class="ask-btn no-print" data-ask-agent="' + esc(requestText) + '">' +
      esc(label || "Ask agent") +
      "</button>"
    );
  }

  /* ---- "What changed" Section (Top priority on Home) ---- */
  function renderChangesBlock(prepared) {
    const summary = VM.summarizeChanges(state.report, prepared);
    if (summary.isFirstRun) return "";
    if (!summary.hasChanges) {
      return '<div class="first-run-line">No changes since last run</div>';
    }

    const html = [];
    html.push('<section class="changes-card" aria-label="What changed">');
    html.push('<div class="changes-head">');
    html.push('<h2 class="section-title">What changed</h2>');
    html.push('<div class="change-meta">');
    if (summary.noReasonCount > 0) {
      html.push('<span class="chip chip-fail">! ' + summary.noReasonCount + " no reason</span>");
    }
    if (summary.verdicts.length > 0) {
      html.push("<span>" + summary.verdictGroups.length + " dates</span>");
    }
    if (summary.config.length > 0) {
      html.push("<span>" + summary.config.length + " config</span>");
    }
    if (summary.inputs.length > 0) {
      html.push("<span>" + summary.inputs.length + " files</span>");
    }
    html.push("</div></div>");

    html.push('<div class="changes-list">');

    /* Causes first: config edits (no-reason direct edits flagged), then input files */
    if (summary.config.length > 0 || summary.inputs.length > 0) {
      html.push('<div class="change-group-label">Edits</div>');
    }
    /* 2. Config changes (no-reason direct edits surfaced first & flagged!) */
    for (let i = 0; i < summary.config.length; i += 1) {
      const cc = summary.config[i];
      const rowCls = cc.missingReason ? "is-no-reason" : "";
      html.push(
        '<div class="change-row ' + rowCls + '">' +
          '<span class="change-main">' +
            '<span class="mono" style="font-weight:600;">' + esc(cc.path) + "</span>" +
            '<span class="change-val">' + esc(cc.beforeText) + " → " + esc(cc.afterText) + "</span>" +
          "</span>" +
          '<span class="change-meta">' +
            (cc.missingReason
              ? '<span class="chip chip-fail">! No reason given</span>'
              : "<span>" + esc(cc.actor) + " · " + esc(cc.reason) + "</span>") +
          "</span>" +
        "</div>"
      );
    }

    /* 3. Input file changes */
    for (let i = 0; i < summary.inputs.length; i += 1) {
      const ic = summary.inputs[i];
      html.push(
        '<div class="change-row">' +
          '<span class="change-main"><span class="mono" style="font-weight:600;">' + esc(ic.file) + "</span></span>" +
          '<span class="change-meta mono">' + esc(ic.beforeShort) + " → " + esc(ic.afterShort) + "</span>" +
        "</div>"
      );
    }

    const verdictRows = [];
    /* Effects: one row per item; each distinct change keeps its source chips */
    for (let i = 0; i < summary.verdictGroups.length; i += 1) {
      const vg = summary.verdictGroups[i];
      const rowCls = vg.direction === "worsened" ? "is-worsened" : vg.direction === "cleared" ? "is-cleared" : "";
      const showSrc = vg.changes.length > 1 || vg.changes.some(function (c) { return c.sources.length > 1; });
      const changeHtml = vg.changes.map(function (vc) {
        const afterBadgeCls = vc.after === "contradiction" ? "chip-contra" : vc.after === "check_failed" ? "chip-fail" : "chip-neutral";
        const srcChips = showSrc
          ? vc.sources.map(function (src) { return '<span class="chip chip-neutral">' + esc(src) + "</span>"; }).join(" ") + " "
          : "";
        let effectHtml = "";
        if (vc.sameVerdictMissChange) {
          effectHtml = '<span class="chip chip-contra nums">' + esc(vc.missChangeText) + "</span>";
        } else {
          const beforeMiss = vc.missesBefore != null ? " (+" + vc.missesBefore + "d)" : "";
          const afterMiss = vc.missesAfter != null ? " (+" + vc.missesAfter + "d)" : "";
          effectHtml =
            "<span>" + esc(vc.beforeLabel + beforeMiss) + "</span>" +
            '<span class="change-arrow" aria-hidden="true">→</span>' +
            '<span class="chip ' + afterBadgeCls + '">' + esc(vc.afterLabel + afterMiss) + "</span>";
        }
        return '<span class="change-meta">' + srcChips + effectHtml + "</span>";
      }).join("");
      const inner =
        '<span class="change-main">' +
          '<strong class="mono">' + esc(vg.item) + "</strong>" +
          (vg.title ? "<span>" + esc(vg.title) + "</span>" : "") +
        "</span>" +
        '<span class="change-effects" style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;">' + changeHtml + "</span>";

      if (vg.openId) {
        verdictRows.push('<button type="button" class="change-row is-clickable ' + rowCls + '" data-open-finding="' + esc(vg.openId) + '">' + inner + "</button>");
      } else {
        verdictRows.push('<div class="change-row ' + rowCls + '">' + inner + "</div>");
      }
    }

    if (verdictRows.length > 0) {
      html.push('<div class="change-group-label">Effect on dates</div>');
      Array.prototype.push.apply(html, verdictRows);
    }

    html.push("</div></section>");
    return html.join("");
  }

  /* ---- PLACE 1: HOME (Dates) ---- */
  function renderHome() {
    const root = document.getElementById("home-root");
    if (!root) return;

    const prepared = getPrepared();
    const signals = VM.getSignals(state.report);
    const pipeline = VM.getPipeline(state.report);
    const health = VM.pipelineHealth(pipeline);
    const ladder = VM.trustLadder(state.report);
    const today = getToday();

    const contras = [];
    const failed = [];
    const unknowns = [];
    const below = [];
    const okList = [];

    for (let i = 0; i < prepared.length; i += 1) {
      const f = prepared[i];
      const cat = effectiveCategory(f);
      if (cat === "contradiction") contras.push(f);
      else if (cat === "check_failed") failed.push(f);
      else if (cat === "unknown") unknowns.push(f);
      else if (cat === "below_threshold") below.push(f);
      else okList.push(f);
    }

    const html = [];

    /* Urgent alert if any finding or check failed — impossible to miss, short */
    if (failed.length > 0 || (health.available && health.failed.length > 0)) {
      const parts = [];
      if (failed.length > 0) parts.push("✕ " + failed.length + " " + getLabels().check_failed.toLowerCase());
      if (health.available && health.failed.length > 0) {
        parts.push("✕ " + health.failed.length + " check failed");
      }
      html.push(
        '<div class="alert-strip" role="alert">' +
          '<div class="alert-strip-items"><span>' + esc(parts.join(" · ")) + "</span></div>" +
          (health.available && health.failed.length > 0
            ? '<button type="button" class="btn btn-sm" data-nav="setup">Inspect checks →</button>'
            : "") +
        "</div>"
      );
    }

    /* Compact Verdict Bar */
    html.push('<div class="verdict-bar" aria-label="Summary">');
    html.push(
      '<div class="stat-pill stat-contra">' +
        '<span class="stat-num">' + contras.length + "</span>" +
        '<span class="stat-label">' + esc(getLabels().contradiction) + "</span>" +
      "</div>"
    );
    if (failed.length > 0) {
      html.push(
        '<div class="stat-pill stat-fail">' +
          '<span class="stat-num">' + failed.length + "</span>" +
          '<span class="stat-label">' + esc(getLabels().check_failed) + "</span>" +
        "</div>"
      );
    }
    if (unknowns.length > 0) {
      html.push(
        '<div class="stat-pill stat-unknown">' +
          '<span class="stat-num">' + unknowns.length + "</span>" +
          '<span class="stat-label">Needs info</span>' +
        "</div>"
      );
    }
    if (signals.length > 0) {
      html.push(
        '<button type="button" class="stat-pill stat-pill-btn stat-signal" data-scroll="signals-anchor" title="Advisory hints, never proofs">' +
          '<span class="stat-num">' + signals.length + "</span>" +
          '<span class="stat-label">◇ Warnings</span>' +
        "</button>"
      );
    }
    if (okList.length > 0) {
      html.push(
        '<button type="button" class="stat-pill stat-pill-btn stat-neutral" data-toggle-ok="true" aria-expanded="' + (state.okOpen ? "true" : "false") + '">' +
          '<span class="stat-num">' + okList.length + "</span>" +
          '<span class="stat-label">○ ' + esc(noContraShortLabel()) + "</span>" +
        "</button>"
      );
    }
    html.push(
      '<button type="button" class="trust-pill-btn" data-open-trust="true" aria-label="How it is checked: trust and audit details">' +
        esc(VM.UI_COPY.howCheckedPill) +
      "</button>"
    );
    html.push("</div>");

    /* Top priority: What changed since last run */
    html.push(renderChangesBlock(prepared));

    /* Wrong Dates Visual Timeline List */
    const scale = VM.computeTimelineScale(contras, today);
    html.push('<div class="dates-list" role="list">');

    if (contras.length === 0 && failed.length === 0 && unknowns.length === 0) {
      html.push(
        '<div class="card"><p class="muted-line">0 contradictions. ' + esc(noContraShortLabel()) + ".</p></div>"
      );
    }

    for (let i = 0; i < contras.length; i += 1) {
      const f = contras[i];
      const s = f.subject || {};
      const bar = scale.barFor(f.id);
      const rules = VM.rulesInFinding(f, state.report);
      const topAct = VM.topActionForFinding(f);
      const committedTxt = VM.formatIsoShortDate(s.committed_date);
      const earliestTxt = VM.formatIsoShortDate(f.earliest_possible);
      const title = s.title || s.item || f.id;
      const crossChip = f.kind === "cross_team" ? '<span class="chip chip-contra">Cross-team</span>' : "";
      const trustBadge = renderTrustChip(f.trust, true);

      const ruleChipsHtml = rules
        .map(function (r) {
          return (
            '<button type="button" class="chip chip-rule" data-open-rule="' + esc(r.id) + '" title="' + esc(r.id) + ' · See rule setting &amp; delayed links">' +
            "◆ " + esc(r.name || r.id) + " +" + esc(r.days) + "d" +
            "</button>"
          );
        })
        .join("");

      html.push(
        '<div class="date-row" role="listitem" data-open-finding="' + esc(f.id) + '">' +
          '<div class="row-identity">' +
            '<button type="button" class="row-title-btn" data-open-finding="' + esc(f.id) + '">' + esc(title) + "</button>" +
            '<div class="row-meta">' +
              '<span class="row-id">' + esc(s.item || f.id) + "</span>" +
              (s.team ? "<span>· " + esc(s.team) + "</span>" : "") +
              crossChip +
              (f.kind === "cross_team" ? "" : sourceBadge(f)) +
              trustBadge +
            "</div>" +
          "</div>" +
          '<div class="row-timeline">' +
            '<div class="tl-dates">' +
              '<span class="tl-date-pair">' +
                '<span title="Claimed date">' + esc(committedTxt) + ' <small class="tl-cue">claimed</small></span>' +
                '<span aria-hidden="true">→</span>' +
                '<span class="tl-earliest" title="Earliest possible date">' + esc(earliestTxt) + ' <small class="tl-cue">earliest</small></span>' +
              "</span>" +
              '<span class="miss-badge">+' + esc(bar.missDays) + "d</span>" +
            "</div>" +
            '<div class="tl-track" aria-hidden="true">' +
              '<div class="tl-bar-base" style="width:' + bar.committedPct + '%;"></div>' +
              '<div class="tl-bar-overrun" style="left:' + bar.committedPct + "%;width:" + bar.overrunPct + '%;"></div>' +
              '<div class="tl-pin" style="left:' + bar.committedPct + '%;"></div>' +
            "</div>" +
            (ruleChipsHtml ? '<div class="row-rules">' + ruleChipsHtml + "</div>" : "") +
          "</div>" +
          '<div class="row-action">' +
            (topAct ? '<span class="action-chip">' + esc(topAct.label) + "</span>" : "") +
            '<span class="row-chevron" aria-hidden="true">›</span>' +
          "</div>" +
        "</div>"
      );
    }

    /* Failed & Unknown rows (unmissable when present) */
    const attention = failed.concat(unknowns, below);
    for (let i = 0; i < attention.length; i += 1) {
      const f = attention[i];
      const cat = effectiveCategory(f);
      const s = f.subject || {};
      const title = s.title || s.item || f.id;
      const vm = verdictChipMeta(f);
      const rowCss = cat === "check_failed" ? "row-fail" : cat === "unknown" ? "row-unknown" : "row-below";
      const unkList = VM.formatUnknowns(f.unknowns);
      const note =
        cat === "check_failed"
          ? VM.displayHeadline(f, pipeline) || (f.checker && f.checker.errors && f.checker.errors[0]) || "Checker rejected"
          : cat === "unknown"
            ? (unkList.length ? "Missing: " + unkList.slice(0, 3).join(", ") : "Missing facts")
            : "+" + (f.misses_by_days || 0) + "d (below " + getMinMiss() + "d)";
      html.push(
        '<div class="date-row ' + rowCss + '" role="listitem" data-open-finding="' + esc(f.id) + '">' +
          '<div class="row-identity">' +
            '<button type="button" class="row-title-btn" data-open-finding="' + esc(f.id) + '">' + esc(title) + "</button>" +
            '<div class="row-meta">' +
              '<span class="row-id">' + esc(s.item || f.id) + "</span>" +
              '<span class="chip ' + vm.css + '"><span aria-hidden="true">' + esc(vm.icon) + "</span> " + esc(vm.text) + "</span>" +
            "</div>" +
          "</div>" +
          '<div class="row-status-text">' + esc(note) + "</div>" +
          '<div class="row-action">' +
            (s.committed_date ? '<span class="action-chip nums">' + esc(VM.formatIsoShortDate(s.committed_date)) + "</span>" : "") +
            '<span class="row-chevron" aria-hidden="true">›</span>' +
          "</div>" +
        "</div>"
      );
    }
    html.push("</div>");

    /* Signals — visually distinct dashed container, ONLY when signals exist */
    if (signals.length > 0) {
      html.push('<section id="signals-anchor" class="signals-box" aria-label="Warnings">');
      html.push(
        '<div class="signals-head">' +
          "<span>◇ Warnings (" + signals.length + ") · not proofs</span>" +
        "</div>"
      );
      html.push('<div class="signals-list">');
      for (let i = 0; i < signals.length; i += 1) {
        const sig = signals[i];
        const checkNode = pipeline ? VM.checkNodeById(pipeline, sig.check_id) : null;
        html.push(
          '<div class="signal-row">' +
            "<span>" +
              (sig.subject && sig.subject.item ? '<strong class="mono">' + esc(sig.subject.item) + "</strong> · " : "") +
              esc(sig.headline || sig.id) +
            "</span>" +
            (checkNode
              ? '<button type="button" class="chip chip-signal" data-open-node="' + esc(checkNode.id) + '">◇ ' + esc(checkNode.title) + "</button>"
              : '<span class="chip chip-signal">◇ Warning</span>') +
          "</div>"
        );
      }
      html.push("</div></section>");
    }

    /* Collapsed "Not proven wrong" list (never green!) */
    if (okList.length > 0) {
      html.push('<section class="ok-disclosure" id="ok-section" aria-label="Not proven wrong">');
      html.push(
        '<button type="button" class="ok-toggle" data-toggle-ok="true" aria-expanded="' + (state.okOpen ? "true" : "false") + '">' +
          "<span>" + (state.okOpen ? "▾" : "▸") + " " + okList.length + " " + esc(noContraShortLabel()) + ' <small class="muted-line">· ' + esc(VM.UI_COPY.notProvenNote) + "</small></span>" +
          '<span class="muted-line" style="font-size:12px;">○</span>' +
        "</button>"
      );
      if (state.okOpen) {
        html.push('<div class="ok-list">');
        for (let i = 0; i < okList.length; i += 1) {
          const okf = okList[i];
          const os = okf.subject || {};
          html.push(
            '<button type="button" class="ok-item" data-open-finding="' + esc(okf.id) + '">' +
              '<span class="ok-item-title"><span class="mono" style="color:var(--ink-3);margin-right:5px;">' + esc(os.item || "") + "</span>" + esc(os.title || okf.id) + "</span>" + sourceBadge(okf) +
              '<span class="ok-item-date">' + esc(VM.formatIsoShortDate(os.committed_date)) + "</span>" +
            "</button>"
          );
        }
        html.push("</div>");
      }
      html.push("</section>");
    }

    root.innerHTML = html.join("");
  }

  /* ---- PLACE 2: SINGLE FINDING (Read-only + Ask agent) ---- */
  function renderFinding() {
    const root = document.getElementById("finding-root");
    if (!root) return;

    const prepared = getPrepared();
    const f = prepared.find(function (x) { return x.id === state.selectedId; }) || prepared[0];
    if (!f) {
      root.innerHTML = '<div class="card"><p class="muted-line">No finding selected.</p></div>';
      return;
    }
    state.selectedId = f.id;

    const idx = prepared.findIndex(function (x) { return x.id === f.id; });
    const prevId = idx > 0 ? prepared[idx - 1].id : null;
    const nextId = idx < prepared.length - 1 ? prepared[idx + 1].id : null;

    const s = f.subject || {};
    const cat = effectiveCategory(f);
    const pipeline = VM.getPipeline(state.report);
    const today = getToday();
    const ruleIds = (state.report.rules || []).map(function (r) { return r.id; });
    const vmChip = verdictChipMeta(f);
    const heroCss = cat === "check_failed" ? "hero-fail" : cat === "unknown" ? "hero-unknown" : cat === "no_contradiction_found" ? "hero-ok" : "";
    const hasChain = Array.isArray(f.chain) && f.chain.length > 0;

    const html = [];

    /* Compact navigation & receipt bar (read-only) */
    html.push(
      '<div class="finding-bar">' +
        '<div class="finding-nav">' +
          '<button type="button" class="btn" data-nav="home">← Dates</button>' +
          '<button type="button" class="btn btn-sm" ' + (prevId ? 'data-open-finding="' + esc(prevId) + '"' : "disabled") + ' aria-label="Previous finding">‹</button>' +
          '<span class="finding-pager">' + (idx + 1) + " / " + prepared.length + "</span>" +
          '<button type="button" class="btn btn-sm" ' + (nextId ? 'data-open-finding="' + esc(nextId) + '"' : "disabled") + ' aria-label="Next finding">›</button>' +
        "</div>" +
        '<div class="finding-actions">' +
          '<button type="button" class="btn" data-print-receipt="true">Print</button>' +
          '<button type="button" class="btn" data-download-receipt="' + esc(f.id) + '">JSON</button>' +
        "</div>" +
      "</div>"
    );

    /* Hero Card */
    html.push('<section class="card finding-hero ' + heroCss + '">');
    html.push('<div class="hero-top">');
    html.push('<span class="chip ' + vmChip.css + '"><span aria-hidden="true">' + esc(vmChip.icon) + "</span> " + esc(vmChip.text) + "</span>");
    if (cat !== "no_contradiction_found") html.push(renderTrustChip(f.trust, false));
    if (f.sources && f.sources.length) {
      html.push('<span class="chip chip-neutral">' + esc(f.sources.join(" + ")) + "</span>");
    }
    html.push("</div>");

    html.push('<h1 class="hero-title">' + esc(s.title || s.item || f.id) + "</h1>");
    html.push(
      '<div class="hero-sub">' +
        '<span class="mono" style="font-weight:700;">' + esc(s.item || f.id) + "</span>" +
        (s.team ? "<span>· " + esc(s.team) + "</span>" : "") +
        (s.consumer ? "<span>· Needed by " + esc(s.consumer) + "</span>" : "") +
      "</div>"
    );

    if (cat === "contradiction" || cat === "below_threshold") {
      html.push(
        '<div class="hero-dates">' +
          '<div class="date-metric"><span class="date-metric-lbl">Committed</span><span class="date-metric-val">' + esc(VM.formatIsoShortDate(s.committed_date, true)) + "</span></div>" +
          '<div class="date-metric"><span class="date-metric-lbl">Earliest</span><span class="date-metric-val is-late">' + esc(VM.formatIsoShortDate(f.earliest_possible, true)) + "</span></div>" +
          '<div class="date-metric"><span class="date-metric-lbl">Gap</span><span class="date-metric-val is-late">+' + esc(f.misses_by_days || 0) + "d late</span></div>" +
        "</div>"
      );
    } else if (cat === "check_failed") {
      const failText = VM.displayHeadline(f, pipeline) || "Could not be verified.";
      const errs = (f.checker && Array.isArray(f.checker.errors) ? f.checker.errors : []).slice(0, 2);
      html.push(
        '<div class="hero-dates" style="flex-direction:column;gap:6px;">' +
          '<strong style="color:var(--fail-ink);">' + esc(failText) + "</strong>" +
          (errs.length ? '<span class="muted-line">' + esc(errs.join(" · ")) + "</span>" : "") +
        "</div>"
      );
    } else if (cat === "unknown") {
      const unk = VM.formatUnknowns(f.unknowns);
      html.push(
        '<div class="hero-dates" style="flex-direction:column;gap:6px;">' +
          "<strong>Committed: " + esc(VM.formatIsoShortDate(s.committed_date, true)) + "</strong>" +
          '<span class="muted-line">Missing: ' + esc(unk.join(", ") || "required facts") + "</span>" +
        "</div>"
      );
    } else {
      html.push(
        '<div class="hero-dates">' +
          '<div class="date-metric"><span class="date-metric-lbl">Committed</span><span class="date-metric-val">' + esc(VM.formatIsoShortDate(s.committed_date, true)) + "</span></div>" +
          '<div class="date-metric"><span class="date-metric-lbl">Status</span><span class="date-metric-val" style="color:var(--neutral);">' + esc(noContraShortLabel()) + "</span></div>" +
        "</div>" +
        '<p class="muted-line" style="margin-top:8px;">Numbers do not rule out this date. Not a guarantee.</p>'
      );
    }

    /* Stacked Proof Timeline Bar */
    if (hasChain) {
      const segData = VM.computeChainSegments(f, today, ruleIds);
      const segHtml = segData.segments
        .filter(function (seg) { return seg.days > 0; })
        .map(function (seg) {
          const titleAttr = (seg.ruleId || seg.item) + " +" + seg.days + "d";
          return '<div class="proof-seg seg-' + esc(seg.factType) + '" style="width:' + seg.widthPct + '%;" title="' + esc(titleAttr) + '"></div>';
        })
        .join("");
      const cutoffHtml = s.committed_date
        ? '<div class="proof-cutoff" style="left:' + segData.committedPct + '%;" data-label="Due ' + esc(VM.formatIsoShortDate(s.committed_date)) + '"></div>'
        : "";
      html.push(
        '<div class="proof-bar-wrap">' +
          '<div class="proof-bar-axis"><span>Today · ' + esc(VM.formatIsoShortDate(today)) + "</span><span>" + esc(VM.formatIsoShortDate(f.earliest_possible)) + " (" + segData.totalDays + "d)</span></div>" +
          '<div class="proof-bar" aria-hidden="true">' + segHtml + cutoffHtml + "</div>"
      );

      let factD = 0, estD = 0, ruleD = 0;
      for (let i = 0; i < f.chain.length; i += 1) {
        const st = f.chain[i];
        const d = Math.max(0, Number(st.days) || 0);
        if (st.fact_type === "hard_fact") factD += d;
        else if (st.fact_type === "rule") ruleD += d;
        else estD += d;
      }
      html.push(
        '<div class="attr-row">' +
          (factD > 0 ? '<span class="chip chip-fact">■ Facts ' + factD + "d</span>" : "") +
          (estD > 0 ? '<span class="chip chip-est">▲ Est ' + estD + "d</span>" : "") +
          (ruleD > 0 ? '<span class="chip chip-rule" style="cursor:default;">◆ Rules ' + ruleD + "d</span>" : "") +
        "</div>"
      );
      html.push("</div>");
    }
    html.push("</section>");

    /* Read-only Proof Chain Steps with clickable Rule chips + tiny "Ask agent" */
    if (hasChain) {
      html.push('<section class="card">');
      html.push('<div class="section-head"><h2 class="section-title">Proof chain</h2></div>');
      html.push('<ol class="chain-list">');
      for (let i = 0; i < f.chain.length; i += 1) {
        const st = f.chain[i];
        const ft = st.fact_type || "estimate";
        const badge =
          ft === "hard_fact" ? '<span class="chip chip-fact">■ Fact</span>'
          : ft === "rule" ? '<span class="chip chip-rule" style="cursor:default;">◆ Rule</span>'
          : ft === "unknown_as_zero" ? '<span class="chip chip-neutral">○ 0d</span>'
          : '<span class="chip chip-est">▲ Est</span>';

        const rId = ft === "rule" ? VM.ruleIdForStep(st, f, ruleIds) : "";
        let bodyHtml = "";
        if (ft === "rule" && rId) {
          const edgeTxt = VM.ruleStepEdgeText(st);
          const ruleObj = (state.report.rules || []).find(function (r) { return r.id === rId; });
          const linkCount = ruleObj && Array.isArray(ruleObj.affected_edges) ? ruleObj.affected_edges.length : 0;
          bodyHtml =
            '<button type="button" class="chip chip-rule" data-open-rule="' + esc(rId) + '">◆ ' + esc(rId) + (linkCount ? " · " + linkCount + " links" : "") + " ▾</button>" +
            '<span class="step-detail">' + esc(edgeTxt || st.detail || "") + "</span>";
        } else {
          bodyHtml =
            '<span class="step-item">' + esc(st.item || "") + (st.title ? " · " + esc(st.title) : "") + "</span>" +
            '<span class="step-detail">' + esc(VM.shortStepSummary(st)) + "</span>";
        }

        const stepReq = VM.buildAgentRequest({
          kind: "step",
          factType: ft,
          ruleId: rId,
          item: st.item,
          days: st.days,
          date: st.date
        });

        html.push(
          '<li class="chain-step">' +
            '<span class="step-num">' + (i + 1) + "</span>" +
            badge +
            '<div class="step-body">' + bodyHtml + "</div>" +
            '<div class="step-right">' +
              '<span class="step-days">+' + esc(st.days) + "d</span>" +
              '<span class="step-date">→ ' + esc(VM.formatIsoShortDate(st.date)) + "</span>" +
              askAgentButton(stepReq, "Ask agent") +
            "</div>" +
          "</li>"
        );
      }
      html.push("</ol></section>");
    }

    /* Options (Keep date vs Re-plan) with Ask agent */
    const opts = VM.partitionOptions(f.options);
    if (opts.decide_now.length > 0 || opts.replan.length > 0) {
      const visibleDecide = state.showAllDecide ? opts.decide_now : opts.decide_now.slice(0, 4);
      const hiddenCount = opts.decide_now.length - visibleDecide.length;

      html.push('<div class="options-grid">');
      html.push('<section class="card">');
      html.push('<div class="section-head"><h2 class="section-title">Keep ' + esc(VM.formatIsoShortDate(s.committed_date)) + "</h2></div>");
      html.push('<div class="opt-list">');
      for (let i = 0; i < visibleDecide.length; i += 1) {
        const o = visibleDecide[i];
        const out = VM.shortOptionOutcome(o);
        const label = VM.shortActionLabel(o);
        const req = VM.buildAgentRequest({ kind: "option", item: s.item || f.id, label: label });
        html.push(
          '<div class="opt-row">' +
            '<span class="opt-text">' + esc(label) + "</span>" +
            '<span class="step-right">' +
              '<span class="opt-outcome' + (out.meets ? " is-meets" : "") + '">' + esc(out.text) + "</span>" +
              askAgentButton(req, "Ask agent") +
            "</span>" +
          "</div>"
        );
      }
      if (hiddenCount > 0) {
        html.push('<button type="button" class="btn btn-sm btn-ghost no-print" data-toggle-options="true">+ ' + hiddenCount + " more</button>");
      } else if (state.showAllDecide && opts.decide_now.length > 4) {
        html.push('<button type="button" class="btn btn-sm btn-ghost no-print" data-toggle-options="true">Show fewer</button>');
      }
      html.push("</div></section>");

      html.push('<section class="card">');
      html.push('<div class="section-head"><h2 class="section-title">Re-plan</h2></div>');
      html.push('<div class="opt-list">');
      for (let i = 0; i < opts.replan.length; i += 1) {
        const o = opts.replan[i];
        const out = VM.shortOptionOutcome(o);
        const label = VM.shortActionLabel(o);
        const depChip = VM.isDependencyRemovalOption(o) ? ' <span class="chip chip-neutral">Dep</span>' : "";
        const req = VM.buildAgentRequest({ kind: "option", item: s.item || f.id, label: label });
        html.push(
          '<div class="opt-row">' +
            '<span class="opt-text">' + esc(label) + depChip + "</span>" +
            '<span class="step-right">' +
              '<span class="opt-outcome' + (out.meets ? " is-meets" : "") + '">' + esc(out.text) + "</span>" +
              askAgentButton(req, "Ask agent") +
            "</span>" +
          "</div>"
        );
      }
      html.push("</div></section>");
      html.push("</div>");
    }

    /* Progressive Disclosure: Checker Audit & Hashes (closed by default) */
    const checks = (f.checker && Array.isArray(f.checker.checks)) ? f.checker.checks : [];
    const checkIds = VM.getFindingCheckIds(f);
    const inputs = VM.summarizeInputs(state.report);
    const checkerMeta = (state.report.meta && state.report.meta.checker) || {};
    html.push(
      '<details class="disclosure no-print">' +
        "<summary>" +
          "<span>▸ Checker proof &amp; hashes (" + checks.length + " checks)</span>" +
          '<span class="muted-line">' + esc(checkerMeta.name || "Independent checker") + "</span>" +
        "</summary>" +
        '<div class="disclosure-body">' +
          '<div class="kv-list">' +
            '<div class="kv-row"><span class="kv-key">Status</span><span class="kv-val">' + (f.checker && f.checker.accepted ? "Accepted" : "Rejected / unverified") + "</span></div>" +
            '<div class="kv-row"><span class="kv-key">Checks</span><span class="kv-val">' +
              checkIds.map(function (cid) {
                const cn = pipeline ? VM.checkNodeById(pipeline, cid) : null;
                return cn
                  ? '<button type="button" class="btn btn-sm btn-ghost" data-open-node="' + esc(cn.id) + '">' + esc(cn.title) + " →</button>"
                  : esc(cid);
              }).join(" ") +
            "</span></div>" +
          "</div>" +
          (checks.length
            ? '<ul style="margin:8px 0;padding-left:18px;color:var(--ink-2);">' +
              checks.map(function (c) { return "<li>" + esc(c) + "</li>"; }).join("") +
              "</ul>"
            : "") +
          (inputs.files.length
            ? '<div class="kv-list" style="margin-top:8px;">' +
              inputs.files.map(function (fi) {
                return '<div class="kv-row"><span class="kv-key mono">' + esc(fi.path) + '</span><span class="kv-val mono">' + esc(fi.shaShort) + "</span></div>";
              }).join("") +
              "</div>"
            : "") +
        "</div>" +
      "</details>"
    );

    html.push(
      '<div class="print-footer">' +
        "Truth Tools · " + esc(checkerMeta.name || "Independent checker") + " · " + esc(VM.leanShortLabel(VM.trustLadder(state.report).lean).replace(/^Lean:/, "Lean proof:")) + " · " +
        inputs.files.map(function (fi) { return esc(fi.path) + " (" + esc(fi.shaShort) + ")"; }).join(" · ") +
      "</div>"
    );

    root.innerHTML = html.join("");
  }

  /* ---- PLACE 3: CHECKS & RULES (100% Read-only + Ask agent) ---- */
  function renderSetup() {
    const root = document.getElementById("setup-root");
    if (!root) return;

    const pipeline = VM.getPipeline(state.report);
    const prepared = getPrepared();
    const signals = VM.getSignals(state.report);
    const health = VM.pipelineHealth(pipeline);
    const ladder = VM.trustLadder(state.report);
    const rawCfg = getReportConfig();
    const reportRules = Array.isArray(state.report.rules) ? state.report.rules : [];
    const rules = reportRules.length ? reportRules : (rawCfg && Array.isArray(rawCfg.rules) ? rawCfg.rules : []);
    const cal = (rawCfg && rawCfg.calendar) || (state.report.meta && state.report.meta.calendar) || { mode: "calendar", weekend: [6, 0], holidays: [] };
    const estPolicy = (rawCfg && rawCfg.estimates && rawCfg.estimates.missing_duration_in_refutation) || "zero_lower_bound";
    const cfgSha = (state.report.meta && state.report.meta.config_sha256) ? VM.shortSha(state.report.meta.config_sha256, 8) : "";

    const html = [];

    /* Header (read-only + single Add check button) */
    html.push(
      '<div class="setup-header">' +
        '<h1 class="setup-title">Checks &amp; Rules</h1>' +
        '<div class="finding-actions">' +
          '<button type="button" class="btn btn-primary" data-open-add-check="true">' + esc(VM.UI_COPY.addCheckButton) + '</button>' +
        "</div>" +
      "</div>"
    );

    /* Health alert only if any failed or disabled */
    if (health.available && (health.failed.length > 0 || health.disabled.length > 0)) {
      const alerts = health.failed.map(function (n) {
        return "✕ " + n.title + " failed: " + n.reason;
      }).concat(health.disabled.map(function (n) {
        return "○ " + n.title + " disabled";
      }));
      html.push('<div class="alert-strip" role="alert"><span>' + esc(alerts.join(" · ")) + "</span></div>");
    }

    html.push('<div class="setup-stack">');

    /* 1. Compact Visual Pipeline Strip */
    const narrow = typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(max-width: 640px)").matches;
    html.push('<details class="card how-checks" aria-label="How it checks"' + (narrow ? "" : " open") + ">");
    html.push(
      '<summary class="section-head">' +
        '<h2 class="section-title">How it checks</h2>' +
        '<button type="button" class="chip chip-neutral" data-open-trust="true">' + esc(VM.leanShortLabel(ladder.lean)) + "</button>" +
      "</summary>"
    );

    if (!pipeline) {
      html.push('<p class="muted-line">Older report — no pipeline data.</p>');
    } else {
      const pipeLabels = Object.assign({}, getLabels(), { no_contradiction_found: noContraShortLabel() });
      const sum = VM.summaryTiles(prepared, signals, pipeLabels);
      const layout = VM.layoutPipeline(pipeline, {
        checkCounts: VM.computeCheckCounts(prepared, signals),
        labels: pipeLabels,
        categoryTotals: sum.counts,
        signalTotal: sum.signals
      });

      const byKey = {};
      layout.columns.forEach(function (c) { byKey[c.key] = c.nodes; });

      const compactCols = [
        { title: "Sources", nodes: byKey.source || [] },
        { title: "Rules", nodes: byKey.rule || [] },
        { title: "Checks", nodes: byKey.check || [] },
        { title: "Checker", nodes: (byKey.verifier || []).concat(byKey.certificate_kind || []) },
        { title: "Results", nodes: byKey.result || [] }
      ];

      html.push('<div class="pipeline-strip">');
      for (let c = 0; c < compactCols.length; c += 1) {
        const col = compactCols[c];
        html.push('<div class="pipe-col"><div class="pipe-col-title">' + esc(col.title) + "</div>");
        for (let j = 0; j < col.nodes.length; j += 1) {
          const n = col.nodes[j];
          const tier = VM.nodeTrustTier(n);
          const stats = VM.nodeKeyStats(n, 2, true);
          const statTxt = stats.length ? stats[0].value + " " + stats[0].label : "";
          const nodeCss =
            (n.status === "failed" ? " is-failed" : "") +
            (n.status === "disabled" ? " is-disabled" : "") +
            (n.type === "rule" ? " is-rule" : "") +
            (tier === "signal" ? " is-signal" : "");
          const badge =
            n.status === "failed" ? '<span class="chip chip-fail">✕ Failed</span>'
            : n.status === "disabled" ? '<span class="chip chip-neutral">Off</span>'
            : n.type === "check" && tier && tier !== "core_verified" ? renderTrustChip(tier, false)
            : n.type === "certificate_kind" ? '<span class="chip chip-neutral">' + esc(VM.leanShortLabel(n.lean)) + "</span>"
            : "";

          html.push(
            '<button type="button" class="pipe-node' + nodeCss + '" data-open-node="' + esc(n.id) + '">' +
              '<span class="pipe-node-title">' + esc(VM.displayTitle(n.title) || n.id) + "</span>" +
              '<span class="pipe-node-meta">' +
                (statTxt ? "<span>" + esc(statTxt) + "</span>" : "") +
                badge +
              "</span>" +
            "</button>"
          );
        }
        html.push("</div>");
      }
      html.push("</div>");
      html.push('<p class="muted-line" style="margin-top:8px;">' + esc(VM.UI_COPY.checkCountNote) + "</p>");
    }
    html.push("</details>");

    /* 2. Team Rules (Read-only, visible settings + delayed links + Ask agent) */
    html.push('<section class="card" aria-label="Team rules">');
    html.push(
      '<div class="section-head">' +
        '<h2 class="section-title">Team rules</h2>' +
        askAgentButton(VM.buildAgentRequest({ kind: "add_rule" }), "Ask agent") +
      "</div>"
    );
    html.push('<div class="rules-list">');
    for (let i = 0; i < rules.length; i += 1) {
      const rule = rules[i];
      const links = VM.ruleAffectedLinks(rule);
      const isHighlight = state.highlightRuleId === rule.id;
      const linksOpen = state.expandedRuleLinks.has(rule.id);
      const tmplShort = VM.templateLabel(rule.template).split(" (")[0];
      const days = rule.params && rule.params.days != null ? rule.params.days : 0;
      const req = VM.buildAgentRequest({ kind: "rule", ruleId: rule.id, template: rule.template, days: days });

      html.push(
        '<div class="ro-rule-row' + (isHighlight ? " is-highlight" : "") + '" id="rule-view-' + esc(rule.id) + '">' +
          '<div class="ro-rule-main">' +
            '<strong class="mono">◆ ' + esc(rule.id) + "</strong>" +
            '<span class="chip chip-neutral">' + esc(tmplShort) + "</span>" +
            '<strong class="nums">' + esc(days) + "d</strong>" +
            '<span class="muted-line">' + esc(VM.describeRuleScope(rule)) + "</span>" +
          "</div>" +
          '<div class="ro-rule-right">' +
            (links.length
              ? '<button type="button" class="chip chip-rule" data-toggle-rule-links="' + esc(rule.id) + '">' + links.length + " links " + (linksOpen ? "▴" : "▾") + "</button>"
              : "") +
            askAgentButton(req, "Ask agent") +
          "</div>" +
          (linksOpen && links.length
            ? '<div class="rule-links-drawer" style="width:100%;">' +
              links.map(function (l) { return '<span class="chip chip-neutral">' + esc(l) + "</span>"; }).join("") +
              "</div>"
            : "") +
        "</div>"
      );
    }
    if (rules.length === 0) {
      html.push('<p class="muted-line">No team rules.</p>');
    }
    html.push("</div></section>");

    /* 3. Read-only Checks & Calendar Grid */
    html.push('<div class="setup-grid">');

    /* Left: Core & Extension Checks (read-only) */
    html.push('<section class="card" aria-label="Checks">');
    html.push('<div class="section-head"><h2 class="section-title">Checks</h2></div>');
    html.push('<div class="toggle-list">');

    const checkNodes = pipeline ? pipeline.nodes.filter(function (n) { return n.type === "check"; }) : [];
    for (let i = 0; i < checkNodes.length; i += 1) {
      const cn = checkNodes[i];
      const cid = VM.checkIdFromNodeId(cn.id);
      const on = cn.status !== "disabled" && !(cn.config && cn.config.enabled === false);
      const tier = VM.nodeTrustTier(cn);
      const params = cn.config && cn.config.params && typeof cn.config.params === "object"
        ? Object.keys(cn.config.params).map(function (k) { return k.replace(/_/g, " ") + ": " + VM.formatChangeValue(cn.config.params[k]); }).join(" · ")
        : "";
      const req = VM.buildAgentRequest({ kind: "check", checkId: cid, title: cn.title, enabled: on });

      html.push(
        '<div class="toggle-row">' +
          '<div class="ro-rule-main">' +
            '<button type="button" class="btn btn-sm btn-ghost" style="padding:0 4px;" data-open-node="' + esc(cn.id) + '">' + esc(cn.title || cid) + "</button>" +
            '<span class="chip ' + (cn.status === "failed" ? "chip-fail" : on ? "chip-neutral" : "chip-unknown") + '">' + (cn.status === "failed" ? "✕ Failed" : on ? "On" : "Off") + "</span>" +
            renderTrustChip(tier, false) +
            (params ? '<span class="muted-line mono">' + esc(params) + "</span>" : "") +
          "</div>" +
          askAgentButton(req, "Ask agent") +
        "</div>"
      );
    }

    html.push(
      '<div class="toggle-row">' +
        '<div class="ro-rule-main"><strong>Min miss</strong><span class="nums">' + esc(getMinMiss()) + "d</span></div>" +
        askAgentButton(VM.buildAgentRequest({ kind: "threshold", minMiss: getMinMiss() }), "Ask agent") +
      "</div>"
    );
    html.push("</div></section>");

    /* Right: Calendar (read-only) */
    html.push('<section class="card" aria-label="Calendar">');
    html.push(
      '<div class="section-head">' +
        '<h2 class="section-title">Calendar</h2>' +
        askAgentButton(VM.buildAgentRequest({ kind: "calendar", mode: cal.mode }), "Ask agent") +
      "</div>"
    );
    const wkDays = Array.isArray(cal.weekend) && cal.weekend.length
      ? cal.weekend.map(function (d) { return DAY_NAMES[d] || d; }).join(", ")
      : "None";
    const hols = Array.isArray(cal.holidays) && cal.holidays.length
      ? cal.holidays.map(function (h) { return VM.formatIsoShortDate(h); }).join(", ")
      : "None";

    html.push(
      '<div class="kv-list">' +
        '<div class="kv-row"><span class="kv-key">Mode</span><span class="kv-val">' + (cal.mode === "working_days" ? "Working days" : "Calendar days") + "</span></div>" +
        '<div class="kv-row"><span class="kv-key">Weekends</span><span class="kv-val">' + esc(wkDays) + "</span></div>" +
        '<div class="kv-row"><span class="kv-key">Holidays</span><span class="kv-val">' + esc(hols) + "</span></div>" +
        '<div class="kv-row"><span class="kv-key">Missing work</span><span class="kv-val">' + (estPolicy === "zero_lower_bound" ? "0d (minimum)" : esc(estPolicy)) + "</span></div>" +
        (cfgSha ? '<div class="kv-row"><span class="kv-key">Config hash</span><span class="kv-val mono">' + esc(cfgSha) + "</span></div>" : "") +
      "</div>"
    );
    html.push("</section>");

    html.push("</div></div>");
    root.innerHTML = html.join("");
  }

  /* ---- Overlays (Drawers & Modals) ---- */
  function openOverlay(kind, type, data, triggerEl) {
    state.overlay = { kind: kind, type: type, data: data || null, triggerEl: triggerEl || document.activeElement };
    renderOverlay();
  }

  function closeOverlay() {
    const prev = state.overlay;
    state.overlay = null;
    document.getElementById("drawer-overlay").hidden = true;
    document.getElementById("modal-overlay").hidden = true;
    if (prev && prev.triggerEl && typeof prev.triggerEl.focus === "function") {
      prev.triggerEl.focus();
    }
  }

  function renderOverlay() {
    const drawerOv = document.getElementById("drawer-overlay");
    const modalOv = document.getElementById("modal-overlay");
    drawerOv.hidden = true;
    modalOv.hidden = true;
    if (!state.overlay) return;

    const ov = state.overlay;
    const isModal = ov.kind === "modal";
    const titleEl = document.getElementById(isModal ? "modal-title" : "drawer-title");
    const bodyEl = document.getElementById(isModal ? "modal-body" : "drawer-body");
    const panelEl = document.getElementById(isModal ? "modal-panel" : "drawer-panel");

    if (ov.type === "trust") {
      titleEl.textContent = "Trust & audit";
      const ladder = VM.trustLadder(state.report);
      const inputs = VM.summarizeInputs(state.report);
      bodyEl.innerHTML =
        '<div class="toggle-list">' +
          ladder.steps.map(function (st) {
            const planned = st.status === "planned";
            const label = st.statusLabel || (st.status === "active" ? "Active" : st.status || "");
            return (
              '<div class="ladder-item' + (planned ? " is-planned" : "") + '">' +
                "<strong>" + st.level + ". " + esc(st.title || st.name || "") + "</strong>" +
                '<span class="chip ' + (planned ? "chip-rule" : "chip-neutral") + '">' + esc(label) + "</span>" +
              "</div>"
            );
          }).join("") +
        "</div>" +
        '<p class="muted-line"><strong>Lean proof (' + esc(ladder.lean.replace(/_/g, " ")) + '):</strong> would certify the ruler (chain math), not whether your tracker export is up to date.</p>' +
        '<p class="muted-line"><strong>Not covered:</strong> stale exports · estimates · people capacity.</p>' +
        '<div class="kv-list">' +
          inputs.files.map(function (fi) {
            return '<div class="kv-row"><span class="kv-key mono">' + esc(fi.path) + '</span><span class="kv-val mono">' + esc(fi.shaShort) + "</span></div>";
          }).join("") +
        "</div>" +
        '<p class="muted-line">Local only — files stay on this device.</p>';
    } else if (ov.type === "how-to-read") {
      titleEl.textContent = VM.UI_COPY.howToReadTitle;
      bodyEl.innerHTML =
        '<ul class="how-to-read">' +
          VM.UI_COPY.howToRead.map(function (line) { return "<li>" + esc(line) + "</li>"; }).join("") +
        "</ul>";
    } else if (ov.type === "rule") {
      const ruleId = ov.data;
      const repRule = (state.report.rules || []).find(function (r) { return r.id === ruleId; }) || { id: ruleId, template: "", params: {} };
      const links = VM.ruleAffectedLinks(repRule);
      const pipeline = VM.getPipeline(state.report);
      const pNode = pipeline ? VM.findNode(pipeline, "rule." + ruleId) : null;
      const used = pNode ? VM.findingsForNode(pNode, getPrepared(), []).findings : [];
      const days = repRule.params && repRule.params.days != null ? repRule.params.days : 0;
      const req = VM.buildAgentRequest({ kind: "rule", ruleId: ruleId, template: repRule.template, days: days });

      titleEl.textContent = "◆ " + ruleId + (repRule.template ? " · " + VM.templateLabel(repRule.template).split(" (")[0] : "");
      bodyEl.innerHTML =
        '<div class="kv-list">' +
          '<div class="kv-row"><span class="kv-key">Setting</span><span class="kv-val">' + esc(days) + " days</span></div>" +
          '<div class="kv-row"><span class="kv-key">Scope</span><span class="kv-val">' + esc(VM.describeRuleScope(repRule)) + "</span></div>" +
          '<div class="kv-row"><span class="kv-key">Delayed links</span><span class="kv-val">' + links.length + "</span></div>" +
        "</div>" +
        (repRule.plain_english ? '<p class="muted-line">' + esc(repRule.plain_english) + "</p>" : "") +
        (links.length
          ? '<div class="rule-links-drawer">' + links.map(function (l) { return '<span class="chip chip-neutral">' + esc(l) + "</span>"; }).join("") + "</div>"
          : "") +
        (used.length
          ? '<div><div class="section-title" style="margin-bottom:6px;">Findings using rule (' + used.length + ')</div><div class="opt-list">' +
              used.slice(0, 6).map(function (uf) {
                return '<button type="button" class="ok-item" data-open-finding="' + esc(uf.id) + '"><span class="ok-item-title">' + esc((uf.subject && uf.subject.title) || uf.id) + '</span><span class="ok-item-date">' + (uf.misses_by_days ? "+" + uf.misses_by_days + "d" : "○") + "</span></button>";
              }).join("") +
            "</div></div>"
          : "") +
        '<div class="finding-actions">' +
          '<button type="button" class="btn btn-primary" data-ask-agent="' + esc(req) + '">Ask agent to change</button>' +
          '<button type="button" class="btn" data-jump-rule="' + esc(ruleId) + '">View in Checks &amp; Rules →</button>' +
        "</div>";
    } else if (ov.type === "node") {
      const pipeline = VM.getPipeline(state.report);
      const node = pipeline ? VM.findNode(pipeline, ov.data) : null;
      if (!node) {
        closeOverlay();
        return;
      }
      const tier = VM.nodeTrustTier(node);
      const tierMeta = tier ? VM.trustTierMeta(tier) : null;
      const produced = VM.findingsForNode(node, getPrepared(), VM.getSignals(state.report));
      const groups = VM.groupProducedFindings(produced.findings);

      titleEl.textContent = VM.displayTitle(node.title) || node.id;
      const parts = [];
      if (node.status === "failed") {
        parts.push('<div class="alert-strip" role="alert"><span>✕ ' + esc(node.error || "Check failed") + "</span></div>");
      }
      if (tierMeta) {
        parts.push("<div>" + renderTrustChip(tier, false) + '<p class="muted-line" style="margin-top:6px;">' + esc(tierMeta.label) + ".</p></div>");
      }
      if (node.question) parts.push('<p class="muted-line"><strong>Question:</strong> ' + esc(node.question) + "</p>");
      if (node.plain_english) parts.push('<p class="muted-line">' + esc(node.plain_english) + "</p>");
      if (node.how_it_decides) parts.push('<p class="muted-line">' + esc(node.how_it_decides) + "</p>");
      parts.push('<div class="kv-list">');
      if (node.config && node.config.key) parts.push('<div class="kv-row"><span class="kv-key">Config</span><span class="kv-val mono">' + esc(node.config.key) + "</span></div>");
      if (node.defined_in) parts.push('<div class="kv-row"><span class="kv-key">File</span><span class="kv-val mono">' + esc(node.defined_in) + "</span></div>");
      if (node.type === "certificate_kind") parts.push('<div class="kv-row"><span class="kv-key">Lean</span><span class="kv-val">' + esc(VM.leanLabel(node.lean)) + "</span></div>");
      parts.push("</div>");

      if (groups.primary.length > 0) {
        parts.push('<div><div class="section-title" style="margin-bottom:6px;">Findings (' + groups.primary.length + ')</div><div class="opt-list">');
        groups.primary.forEach(function (pf) {
          parts.push('<button type="button" class="ok-item" data-open-finding="' + esc(pf.id) + '"><span class="ok-item-title">' + esc(pf.title || pf.item) + '</span><span class="ok-item-date">' + (pf.missDays ? "+" + pf.missDays + "d" : "") + "</span></button>");
        });
        parts.push("</div></div>");
      }
      if (produced.signals.length > 0) {
        parts.push('<div><div class="section-title" style="margin-bottom:6px;">Warnings (' + produced.signals.length + ')</div><div class="opt-list">');
        produced.signals.forEach(function (sg) {
          parts.push('<div class="signal-row"><span>' + esc(sg.headline || sg.id) + "</span></div>");
        });
        parts.push("</div></div>");
      }
      if (node.type === "rule") {
        const rid = VM.ruleIdFromNode(node);
        const days = node.config && node.config.params && node.config.params.days;
        parts.push('<button type="button" class="btn btn-primary" data-ask-agent="' + esc(VM.buildAgentRequest({ kind: "rule", ruleId: rid, days: days })) + '">Ask agent to change</button>');
      } else if (node.type === "check") {
        const cid = VM.checkIdFromNodeId(node.id);
        const on = node.status !== "disabled" && !(node.config && node.config.enabled === false);
        parts.push('<button type="button" class="btn btn-primary" data-ask-agent="' + esc(VM.buildAgentRequest({ kind: "check", checkId: cid, title: node.title, enabled: on })) + '">Ask agent to change</button>');
      }
      bodyEl.innerHTML = parts.join("");
    } else if (ov.type === "ask-agent") {
      titleEl.textContent = "Ask your AI agent";
      bodyEl.innerHTML =
        '<p class="muted-line">' + esc(VM.UI_COPY.readOnlyLine) + "</p>" +
        '<textarea id="ask-agent-input" class="textarea" aria-label="Request for AI agent">' + esc(ov.data || "") + "</textarea>" +
        '<div class="finding-actions">' +
          '<button type="button" class="btn btn-primary" id="btn-copy-ask-agent">Copy</button>' +
        "</div>";
    } else if (ov.type === "add-check") {
      titleEl.textContent = "Add a check";
      const prompt = VM.buildAgentPrompt(state.agentPromptDraft);
      bodyEl.innerHTML =
        '<p class="muted-line">' + esc(VM.UI_COPY.readOnlyLine) + "</p>" +
        '<textarea id="agent-check-desc" class="textarea" aria-label="Describe the check you want" placeholder="Describe the check you want (e.g. warn when done item is still blocked)">' + esc(state.agentPromptDraft) + "</textarea>" +
        '<p class="muted-line">' + esc(VM.UI_COPY.customChecksNote) + '</p>' +
        '<div class="finding-actions">' +
          '<button type="button" class="btn btn-primary" id="btn-copy-agent-prompt">Copy prompt</button>' +
        "</div>" +
        '<details class="disclosure" style="margin-top:4px;">' +
          "<summary><span>▸ Prompt preview</span></summary>" +
          '<div class="disclosure-body"><textarea id="agent-prompt-out" class="code-box" readonly aria-label="Generated agent prompt">' + esc(prompt) + "</textarea></div>" +
        "</details>";
    } else if (ov.type === "load") {
      titleEl.textContent = "Load report";
      bodyEl.innerHTML =
        '<div id="report-dropzone" class="dropzone">' +
          "<strong>Drop truth-report/v2 JSON</strong>" +
          '<div class="finding-actions">' +
            '<button type="button" class="btn btn-primary" id="btn-choose-report">Choose JSON file</button>' +
            '<button type="button" class="btn" id="btn-load-sample">Load sample</button>' +
          "</div>" +
          '<span class="muted-line mono">' + esc(state.reportSource) + "</span>" +
        "</div>";
    }

    (isModal ? modalOv : drawerOv).hidden = false;
    panelEl.focus();
  }

  /* ---- Navigation & Rendering ---- */
  function setView(viewName, findingId) {
    state.view = TABS.indexOf(viewName) !== -1 ? viewName : "home";
    if (findingId) {
      state.selectedId = findingId;
      state.showAllDecide = false;
    }

    document.getElementById("panel-home").hidden = state.view !== "home";
    document.getElementById("panel-finding").hidden = state.view !== "finding";
    document.getElementById("panel-setup").hidden = state.view !== "setup";

    document.getElementById("tab-home").setAttribute("aria-selected", state.view !== "setup" ? "true" : "false");
    document.getElementById("tab-setup").setAttribute("aria-selected", state.view === "setup" ? "true" : "false");

    if (state.view === "home") renderHome();
    else if (state.view === "finding") renderFinding();
    else renderSetup();
  }

  function loadReportFromText(rawText, fileName) {
    try {
      const data = JSON.parse(rawText);
      if (!data || data.schema !== "truth-report/v2" || !Array.isArray(data.findings)) {
        throw new Error("Expected truth-report/v2 JSON.");
      }
      state.report = data;
      state.reportSource = fileName || "Loaded JSON";
      state.okOpen = false;
      state.selectedId = null;
      closeOverlay();
      setView("home");
      showToast("Loaded " + state.reportSource);
    } catch (err) {
      showToast("Invalid report: " + (err.message || err));
    }
  }

  function downloadJson(filename, obj) {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function copyText(text, okMsg) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(okMsg || "Copied");
    } catch (_e) {
      showToast("Copy blocked — select and copy manually");
    }
  }

  /* ---- Theme ---- */
  function initTheme() {
    let saved = null;
    try { saved = localStorage.getItem("tt_theme"); } catch (_e) {}
    applyTheme(saved === "dark" ? "dark" : "light");
  }

  function applyTheme(mode) {
    const dark = mode === "dark";
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    const btn = document.getElementById("theme-toggle");
    if (btn) btn.setAttribute("aria-pressed", dark ? "true" : "false");
    try { localStorage.setItem("tt_theme", dark ? "dark" : "light"); } catch (_e) {}
  }

  /* ---- Event Delegation ---- */
  function bindEvents() {
    document.getElementById("brand-home").addEventListener("click", function () { setView("home"); });
    document.getElementById("tab-home").addEventListener("click", function () { setView("home"); });
    document.getElementById("tab-setup").addEventListener("click", function () { setView("setup"); });
    document.getElementById("btn-open-load").addEventListener("click", function (e) { openOverlay("modal", "load", null, e.currentTarget); });
    document.getElementById("btn-open-trust").addEventListener("click", function (e) { openOverlay("modal", "how-to-read", null, e.currentTarget); });
    document.getElementById("theme-toggle").addEventListener("click", function () {
      const cur = document.documentElement.getAttribute("data-theme");
      applyTheme(cur === "dark" ? "light" : "dark");
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && state.overlay) {
        closeOverlay();
      }
    });

    document.addEventListener("click", function (e) {
      const target = e.target;

      if (target.closest("[data-close-overlay]")) {
        closeOverlay();
        return;
      }

      const askBtn = target.closest("[data-ask-agent]");
      if (askBtn) {
        e.stopPropagation();
        openOverlay("modal", "ask-agent", askBtn.getAttribute("data-ask-agent"), askBtn);
        return;
      }

      const ruleBtn = target.closest("[data-open-rule]");
      if (ruleBtn) {
        e.stopPropagation();
        openOverlay("drawer", "rule", ruleBtn.getAttribute("data-open-rule"), ruleBtn);
        return;
      }

      const nodeBtn = target.closest("[data-open-node]");
      if (nodeBtn) {
        e.stopPropagation();
        openOverlay("drawer", "node", nodeBtn.getAttribute("data-open-node"), nodeBtn);
        return;
      }

      const trustBtn = target.closest("[data-open-trust]");
      if (trustBtn) {
        openOverlay("drawer", "trust", null, trustBtn);
        return;
      }

      const addCheckBtn = target.closest("[data-open-add-check]");
      if (addCheckBtn) {
        openOverlay("modal", "add-check", null, addCheckBtn);
        return;
      }

      const jumpRuleBtn = target.closest("[data-jump-rule]");
      if (jumpRuleBtn) {
        const rid = jumpRuleBtn.getAttribute("data-jump-rule");
        closeOverlay();
        state.highlightRuleId = rid;
        setView("setup");
        const el = document.getElementById("rule-view-" + rid);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }

      const navBtn = target.closest("[data-nav]");
      if (navBtn) {
        setView(navBtn.getAttribute("data-nav"));
        return;
      }

      const scrollBtn = target.closest("[data-scroll]");
      if (scrollBtn) {
        const el = document.getElementById(scrollBtn.getAttribute("data-scroll"));
        if (el) el.scrollIntoView({ behavior: "smooth" });
        return;
      }

      if (target.closest("[data-toggle-ok]")) {
        state.okOpen = !state.okOpen;
        renderHome();
        return;
      }

      const findingBtn = target.closest("[data-open-finding]");
      if (findingBtn) {
        const fid = findingBtn.getAttribute("data-open-finding");
        if (state.overlay) closeOverlay();
        setView("finding", fid);
        window.scrollTo({ top: 0 });
        return;
      }

      if (target.closest("[data-toggle-options]")) {
        state.showAllDecide = !state.showAllDecide;
        renderFinding();
        return;
      }

      if (target.closest("[data-print-receipt]")) {
        window.print();
        return;
      }

      const dlBtn = target.closest("[data-download-receipt]");
      if (dlBtn) {
        const fid = dlBtn.getAttribute("data-download-receipt");
        const f = getPrepared().find(function (x) { return x.id === fid; });
        if (f) {
          downloadJson("proof-receipt-" + (f.subject && f.subject.item ? f.subject.item : fid) + ".json", {
            schema: "truth-proof-receipt/v1",
            meta: state.report.meta,
            finding: f,
            rules: state.report.rules || []
          });
          showToast("Downloaded JSON receipt");
        }
        return;
      }

      const toggleLinks = target.closest("[data-toggle-rule-links]");
      if (toggleLinks) {
        const rid = toggleLinks.getAttribute("data-toggle-rule-links");
        if (state.expandedRuleLinks.has(rid)) state.expandedRuleLinks.delete(rid);
        else state.expandedRuleLinks.add(rid);
        renderSetup();
        return;
      }

      if (target.id === "btn-copy-ask-agent") {
        const inp = document.getElementById("ask-agent-input");
        copyText(inp ? inp.value : "", "Copied for agent");
        return;
      }

      if (target.id === "btn-copy-agent-prompt") {
        copyText(VM.buildAgentPrompt(state.agentPromptDraft), "Copied agent prompt");
        return;
      }

      if (target.id === "btn-choose-report") {
        document.getElementById("report-file-input").click();
        return;
      }

      if (target.id === "btn-load-sample") {
        state.report = deepClone(EMBEDDED_SAMPLE_REPORT);
        state.reportSource = "Project Lumen sample (offline)";
        state.okOpen = false;
        closeOverlay();
        setView("home");
        showToast("Loaded sample report");
      }
    });

    document.addEventListener("input", function (e) {
      const t = e.target;
      if (t.id === "agent-check-desc") {
        state.agentPromptDraft = t.value;
        const out = document.getElementById("agent-prompt-out");
        if (out) out.value = VM.buildAgentPrompt(t.value);
      }
    });

    document.addEventListener("change", function (e) {
      const t = e.target;
      if (t.id === "report-file-input") {
        const file = t.files && t.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = function () {
          loadReportFromText(String(reader.result || ""), file.name);
        };
        reader.readAsText(file);
        t.value = "";
      }
    });

    document.addEventListener("dragover", function (e) {
      const dz = e.target.closest("#report-dropzone");
      if (!dz) return;
      e.preventDefault();
      dz.classList.add("is-dragover");
    });
    document.addEventListener("dragleave", function (e) {
      const dz = e.target.closest("#report-dropzone");
      if (!dz) return;
      dz.classList.remove("is-dragover");
    });
    document.addEventListener("drop", function (e) {
      const dz = e.target.closest("#report-dropzone");
      if (!dz) return;
      e.preventDefault();
      dz.classList.remove("is-dragover");
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () { loadReportFromText(String(reader.result || ""), file.name); };
      reader.readAsText(file);
    });
  }

  async function init() {
    initTheme();
    const loaded = await loadInitialReport();
    state.report = loaded.report;
    state.reportSource = loaded.source;
    bindEvents();
    setView("home");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
