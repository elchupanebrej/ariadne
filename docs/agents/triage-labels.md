# Triage Labels

The triage workflow uses five state roles stored in the `Status:` line of local issue files.

| Role in Matt Pocock skills | Value in `Status:` | Meaning |
| --- | --- | --- |
| `needs-triage` | `needs-triage` | Maintainer needs to evaluate this issue |
| `needs-info` | `needs-info` | Waiting on reporter for more information |
| `ready-for-agent` | `ready-for-agent` | Fully specified, ready for an AFK agent |
| `ready-for-human` | `ready-for-human` | Requires human implementation |
| `wontfix` | `wontfix` | Will not be actioned |

When a skill mentions a state role, use the corresponding value in the issue file's `Status:` line.
