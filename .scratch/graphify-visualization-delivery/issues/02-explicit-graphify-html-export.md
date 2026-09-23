# 02: Explicit Graphify HTML Generation & Dependency Fail-Fast

**What to build:** The explicit `ariadne viz --format graphify` (and alias `--format interactive`) pipeline that detects host `graphify` installation, isolates intermediate graph data in `.ariadne/reports/graphify/graph.json`, executes `graphify export html`, and outputs the interactive visualization at `.ariadne/reports/graphify/graph.html`, while failing fast with exit code 1 and actionable installation instructions if `graphify` is absent.

**Blocked by:** 01: Graphify Node-Link Projection & JSON Export

**Status:** ready-for-agent

- [ ] Running `ariadne viz --format graphify` (or `--format interactive`) checks whether `graphify` is accessible in host `PATH`.
- [ ] When `graphify` is missing on explicit request, the command exits with code 1 and prints actionable install instructions (`uv tool install graphifyy` or `pip install graphifyy`) to stderr.
- [ ] When `graphify` is present, Ariadne writes `.ariadne/reports/graphify/graph.json` and invokes `graphify export html --graph <path>`.
- [ ] The generated interactive visualization is confirmed at `.ariadne/reports/graphify/graph.html` and its project-relative path is printed to stdout.
- [ ] All intermediate and final artifacts remain strictly contained in `.ariadne/reports/graphify/`, never touching repository root `graphify-out/`.
- [ ] Automated CLI integration tests verify exit code 1 on missing binary and successful generation when binary execution is mocked.
