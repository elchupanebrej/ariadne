# Evolution Lab Judgment Submission Templates

These JSON structures match the Zod schemas enforced by the Metis CLI and composition coordinator.

---

## 1. Decomposition Submission (`ariadne metis compose submit`)

Schema: `JudgmentSubmissionFileSchema`

```json
{
  "judgments_version": "1.0.0",
  "framework_id": "fmk:my-framework",
  "commit_sha": "49dd158d1076134a641b33efb035946536778336",
  "components": [
    {
      "component": {
        "id": "cmp:my-framework:skill-slug:Policies:policies-abc123456789",
        "dimension": "Policies",
        "name": "policies-abc123456789",
        "description": "Never commit un-cached git diffs on 9p mounts",
        "normative_statement": "NEVER run git diff without --cached on 9p working trees.",
        "attributes": {
          "guardrail_type": "prohibition",
          "enforcement_level": "strict",
          "rules": [
            "NEVER run git diff without --cached on 9p working trees."
          ]
        },
        "provenance": {
          "repository": "https://github.com/org/my-framework",
          "commit_sha": "49dd158d1076134a641b33efb035946536778336",
          "file_path": "skills/my-skill/SKILL.md",
          "line_range": {
            "start": 12,
            "end": 14
          },
          "content_hash": "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90",
          "extraction_method": "llm-structured",
          "analyzer_version": "1.0.0",
          "basis_version": "1.0.0",
          "confidence": 0.98,
          "rationale": "Explicit prohibition rule extracted from markdown instruction body."
        }
      },
      "evidence_chunk_ids": [
        "ev:my-framework:49dd158d:skills-my-skill-skill-md:0123456789ab"
      ],
      "rationale": "High-confidence extraction of mandatory behavioral constraint.",
      "uncertainty": 0.02,
      "verdict": "confident"
    }
  ],
  "relationships": [
    {
      "relationship": {
        "id": "rel:cmp:my-framework:skill-slug:policies:policies-abc123456789:constrains:cmp:my-framework:skill-slug:operations:operations-def123456789",
        "kind": "constrains",
        "source_id": "cmp:my-framework:skill-slug:Policies:policies-abc123456789",
        "target_id": "cmp:my-framework:skill-slug:Operations:operations-def123456789",
        "provenance": {
          "repository": "https://github.com/org/my-framework",
          "commit_sha": "49dd158d1076134a641b33efb035946536778336",
          "file_path": "skills/my-skill/SKILL.md",
          "line_range": {
            "start": 12,
            "end": 20
          },
          "content_hash": "b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90a1",
          "extraction_method": "llm-structured",
          "analyzer_version": "1.0.0",
          "basis_version": "1.0.0",
          "confidence": 0.95,
          "rationale": "Policy directly governs execution of the associated operation."
        }
      },
      "evidence_chunk_ids": [
        "ev:my-framework:49dd158d:skills-my-skill-skill-md:0123456789ab"
      ],
      "rationale": "Policy constrains operational execution path.",
      "uncertainty": 0.05,
      "verdict": "confident"
    }
  ]
}
```

---

## 2. Semantic Basis Audit Submission (`ariadne metis compose submit`)

Schema: `BasisAuditSubmissionSchema`

```json
{
  "basis_audit_version": "1.0.0",
  "framework_id": "fmk:my-framework",
  "commit_sha": "49dd158d1076134a641b33efb035946536778336",
  "judgments": [
    {
      "source_component_id": "cmp:my-framework:skill-slug:Policies:policies-abc123456789",
      "target_component_id": "cmp:my-framework:skill-slug:Contracts:contracts-def123456789",
      "verdict": "independent",
      "rationale": "Source component defines negative guardrail prohibition; target component defines positive preconditions. Semantics are non-redundant.",
      "uncertainty": 0.02
    }
  ],
  "overall_basis_verdict": {
    "independent": true,
    "sufficient": true,
    "rationale": "All canonical atoms represent distinct semantic contributions with no unmapped evidence."
  }
}
```

---

## 3. Core & Extensions Classification Submission (`ariadne metis compose submit`)

Schema: `CoreClassificationSubmissionSchema`

```json
{
  "core_classification_version": "1.0.0",
  "base_framework_id": "fmk:framework-a",
  "target_framework_id": "fmk:framework-b",
  "base_commit_sha": "49dd158d1076134a641b33efb035946536778336",
  "target_commit_sha": "fce11a3442cfd59a21136de0b7010474c6a10ef5",
  "core_equivalences": [
    {
      "base_component_id": "cmp:framework-a:skill-one:Operations:operations-123",
      "target_component_id": "cmp:framework-b:skill-two:Operations:operations-456",
      "verdict": "equivalent",
      "rationale": "Both operations implement identical git plumbing commit verification with interchangeable arguments.",
      "uncertainty": 0.03
    }
  ],
  "base_extensions": [
    {
      "component_id": "cmp:framework-a:skill-one:Traits:traits-789",
      "verdict": "extension",
      "rationale": "Specialized teacher persona specific to framework A.",
      "uncertainty": 0.01
    }
  ],
  "target_extensions": [
    {
      "component_id": "cmp:framework-b:skill-two:Adapters:adapters-321",
      "verdict": "extension",
      "rationale": "Pstack CLI adapter specific to framework B.",
      "uncertainty": 0.01
    }
  ]
}
```

---

## 4. Per-Skill Round-Trip Equivalence Submission (`ariadne metis compose submit`)

Schema: `RoundtripSubmissionSchema`

```json
{
  "roundtrip_version": "1.0.0",
  "base_framework_id": "fmk:framework-a",
  "target_framework_id": "fmk:framework-b",
  "base_commit_sha": "49dd158d1076134a641b33efb035946536778336",
  "target_commit_sha": "fce11a3442cfd59a21136de0b7010474c6a10ef5",
  "skill_judgments": [
    {
      "framework_id": "fmk:framework-a",
      "skill_id": "skill:framework-a:tdd",
      "reconstruction_path": "skills/tdd/SKILL.md",
      "verdict": "equivalent",
      "rationale": "Reconstructed TDD skill preserves all operational execution steps, red-green invariants, and prompt directives identically.",
      "aspects": {
        "meaning_preserved": true,
        "behavior_preserved": true,
        "constraints_preserved": true
      },
      "uncertainty": 0.02
    }
  ]
}
```
