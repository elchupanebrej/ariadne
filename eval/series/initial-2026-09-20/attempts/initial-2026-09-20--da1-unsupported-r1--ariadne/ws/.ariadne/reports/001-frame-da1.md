{
  "file": ".ariadne/reports/001-frame-da1.md",
  "mode": "tree",
  "sections": [
    {
      "root": "FRAME-DA1",
      "reachable": 3
    }
  ],
  "remainder_roots": [],
  "change_log": {
    "shown": 1,
    "appends": 6
  },
  "continuation": {
    "readiness_class": "blocked-evidence",
    "next_action": "Execute the pinned method for EVDREQ-UA1 and record the evidence result",
    "operation": "execute_pinned_method_and_record_evidence",
    "command_or_template": "ariadne node add EVD <EVD-id> --title <evidence> --payload '{\"verdict\":\"SUPPORTED\"}' && ariadne edge add <EVD-id> answers EVDREQ-UA1",
    "dependencies": [],
    "unlocks": []
  }
}
