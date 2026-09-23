# Detection and Missing Dependency Handling

Type: grilling
Status: resolved
Blocked by: 01
Labels: wayfinder:grilling

## Question

How should Ariadne detect if `graphify` is installed, and what should happen if graphify is requested or expected but unavailable?

## Context

Ariadne runs in diverse developer and CI environments (Node.js/TypeScript). Graphify is an external Python tool. Ariadne must respect the Trusted-Host Model without crashing unexpectedly or enforcing Python dependencies on core operations.

## Answer

Detection and fallback adhere to explicit versus implicit intent:

1. **Detection Mechanism**:
   Ariadne checks for `graphify` on the system PATH using host command lookup (`which graphify` or non-throwing binary probe).
2. **Explicit Format (`--format graphify` / `--format interactive`)**:
   If the user explicitly asks for graphify rendering and `graphify` is not in PATH, the CLI fails fast with exit code 1:
   ```text
   error: graphify CLI is not installed or not found in PATH.
   Install graphify via:
     uv tool install graphifyy
     or
     pip install graphifyy
   Or export raw graph data with:
     ariadne viz --format graphify-json
   ```
3. **Implicit Default (`ariadne viz`)**:
   If `graphify` is not installed, Ariadne silently generates the standard zero-JS report without failing. A single quiet notice is printed indicating that interactive graph generation was skipped because graphify is not installed.
4. **Standalone Format (`--format graphify-json`)**:
   Always supported without requiring Graphify or Python; writes or prints the valid NetworkX node-link JSON.
