# 03: Automatic Interactive Generation & Linking in Default Viz

**What to build:** Automatic enhancement of the default `ariadne viz` command so that whenever `graphify` is installed, it automatically generates the interactive graph in `.ariadne/reports/graphify/graph.html` alongside the zero-JS report and embeds a direct link to it in the report header, while quietly and gracefully generating the static report without errors if `graphify` is absent.

**Blocked by:** 02: Explicit Graphify HTML Generation & Dependency Fail-Fast

**Status:** ready-for-agent

- [ ] Running default `ariadne viz` generates the canonical zero-JS HTML report in `.ariadne/reports/<ordinal>-<slug>.html`.
- [ ] If `graphify` is detected in `PATH`, `.ariadne/reports/graphify/graph.html` is automatically built, and an "Interactive Graphify View" link badge is embedded in the static report header.
- [ ] If `graphify` is not installed, the command completes successfully, produces the static report, and logs an informational notice explaining that interactive graph generation was skipped.
- [ ] Existing visualization formats (`--format dot`, `--format svg`, `--format mermaid`) remain completely unaffected and operational.
- [ ] End-to-end integration tests verify dual-generation with linking when graphify is present, and quiet graceful degradation when absent.
