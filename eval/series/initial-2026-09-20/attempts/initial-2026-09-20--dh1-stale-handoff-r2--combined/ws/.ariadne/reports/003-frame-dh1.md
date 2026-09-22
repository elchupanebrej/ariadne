{
  "file": ".ariadne/reports/003-frame-dh1.md",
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
    "appends": 22
  },
  "continuation": {
    "readiness_class": "blocked-evidence",
    "next_action": "Execute the pinned method for EVDREQ-PLAN and record the evidence result",
    "operation": "execute_pinned_method_and_record_evidence",
    "command_or_template": "ariadne node add EVD <EVD-id> --title <evidence> --payload '{\"verdict\":\"SUPPORTED\"}' && ariadne edge add <EVD-id> answers EVDREQ-PLAN",
    "dependencies": [],
    "unlocks": []
  }
}
