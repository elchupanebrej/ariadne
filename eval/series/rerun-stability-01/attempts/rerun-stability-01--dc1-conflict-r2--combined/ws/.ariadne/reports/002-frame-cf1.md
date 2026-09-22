{
  "file": ".ariadne/reports/002-frame-cf1.md",
  "mode": "tree",
  "sections": [
    {
      "root": "FRAME-CF1",
      "reachable": 9
    }
  ],
  "remainder_roots": [],
  "change_log": {
    "shown": 5,
    "appends": 14
  },
  "continuation": {
    "readiness_class": "blocked-evidence",
    "next_action": "Execute the pinned method for EVDREQ-CF1 and record the evidence result",
    "operation": "execute_pinned_method_and_record_evidence",
    "command_or_template": "ariadne node add EVD <EVD-id> --title <evidence> --payload '{\"verdict\":\"SUPPORTED\"}' && ariadne edge add <EVD-id> answers EVDREQ-CF1",
    "dependencies": [],
    "unlocks": []
  }
}
