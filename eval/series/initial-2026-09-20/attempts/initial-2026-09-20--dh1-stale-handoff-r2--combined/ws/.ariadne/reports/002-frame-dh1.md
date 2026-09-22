{
  "file": ".ariadne/reports/002-frame-dh1.md",
  "mode": "tree",
  "sections": [
    {
      "root": "FRAME-DH1",
      "reachable": 8
    }
  ],
  "remainder_roots": [],
  "change_log": {
    "shown": 10,
    "appends": 21
  },
  "continuation": {
    "readiness_class": "insufficient-information",
    "next_action": "Raise an explicit UNK for UNK-PLAN plus one evidence request",
    "operation": "raise_unknown_and_evidence_request",
    "command_or_template": "ariadne node add UNK <new-id> --title <statement> --payload '{\"provenance_type\":\"UNKNOWN\"}' && ariadne node add EVDREQ <EVDREQ-id> --title <question> --payload '{\"claim\":\"UNK-PLAN\"}' && ariadne edge add <EVDREQ-id> tests UNK-PLAN",
    "dependencies": [],
    "unlocks": []
  }
}
