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
    "shown": 9,
    "appends": 20
  },
  "continuation": {
    "readiness_class": "blocked",
    "diagnostic": {
      "severity": "error",
      "code": "invalidated-path",
      "message": "Node CAN-A is invalidated; every candidate path through this frame crosses it.",
      "target": "CAN-A",
      "fix": "Raise a fresh candidate that does not depend on CAN-A."
    }
  }
}
