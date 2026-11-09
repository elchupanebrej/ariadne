import type { CanonicalIRDocument, ComponentDefinition } from "../metamodel/schema.js";
import type { DriftCategory } from "./schemas.js";

export interface SyntheticDriftFixture {
  fixture_id: string;
  primary: DriftCategory;
  expected_categories: readonly DriftCategory[];
  createPair: () => readonly [CanonicalIRDocument, CanonicalIRDocument];
}

export const SYNTHETIC_DRIFT_FIXTURE_MARKDOWN = [
  "---", "name: harness", "description: Synthetic agent harness", "---",
  "# Contract", "The agent MUST preserve the accepted interface.",
  "# Policy", "The agent MUST NOT push directly to main.",
  "# Workflow", "The workflow executes compile then verify.",
  "# Persona", "The agent persona tone remains concise.",
  "# Artifact", "The output report template uses JSON.",
  "# State", "Session memory cache retains only the current run.",
  "# Adapter", "MCP adapter runtime uses the configured protocol.",
  "# Evaluator", "The test oracle verifies output AST structure before acceptance.",
  "```bash", "npm run build", "```",
].join("\n");

type ComponentDimension = ComponentDefinition["dimension"];
type ComponentForDimension<D extends ComponentDimension> = Extract<ComponentDefinition, { dimension: D }>;

function updateDimension<D extends ComponentDimension>(
  document: CanonicalIRDocument,
  dimension: D,
  update: (component: ComponentForDimension<D>) => ComponentForDimension<D>,
): CanonicalIRDocument {
  let found = false;
  const componentDefinitions = document.component_definitions.map((component) => {
    if (component.dimension !== dimension || found) return component;
    found = true;
    return update(component as ComponentForDimension<D>);
  });
  if (!found) throw new Error(`Synthetic fixture is missing a ${dimension} component`);
  return { ...document, component_definitions: componentDefinitions };
}

function withPrecedesRelationship(document: CanonicalIRDocument): CanonicalIRDocument {
  const relation = document.relationships[0];
  if (!relation) throw new Error("Synthetic fixture needs a source relationship for workflow tests");
  return { ...document, relationships: [...document.relationships, { ...relation, id: `${relation.id}:branch`, kind: "precedes" }] };
}

/** Exact fixture catalog from §6.4, shared by tests and the exported quality audit. */
export function createSyntheticDriftFixtureCatalog(
  base: CanonicalIRDocument,
  targetBase: CanonicalIRDocument,
): SyntheticDriftFixture[] {
  return [
    {
      fixture_id: "fixture:01:contract-drift",
      primary: "contract-drift",
      expected_categories: ["contract-drift", "source-drift"],
      createPair: () => [base, updateDimension(targetBase, "Contracts", (component) => ({
        ...component,
        attributes: { ...component.attributes, required_capabilities: ["repository access"] },
      }))],
    },
    {
      fixture_id: "fixture:02:tool-drift",
      primary: "operation-drift",
      expected_categories: ["operation-drift", "source-drift", "dependency-drift"],
      createPair: () => [base, updateDimension(targetBase, "Operations", (component) => ({
        ...component,
        attributes: {
          ...component.attributes,
          command_template: "npm run build -- --strict",
          tool_arguments: { strict: { type: "boolean" } },
          package_dependencies: ["typescript"],
        },
      }))],
    },
    {
      fixture_id: "fixture:03:workflow-drift",
      primary: "workflow-drift",
      expected_categories: ["workflow-drift", "source-drift"],
      createPair: () => [base, withPrecedesRelationship(updateDimension(targetBase, "Workflows", (component) => ({
        ...component,
        attributes: { ...component.attributes, phases: [...component.attributes.phases, "approval"], transition_edges: ["execute->approval", "approval->verify"] },
      })))],
    },
    {
      fixture_id: "fixture:04:trait-drift",
      primary: "trait-drift",
      expected_categories: ["trait-drift", "semantic-drift", "source-drift"],
      createPair: () => [base, updateDimension(targetBase, "Traits", (component) => ({
        ...component,
        description: "The persona is verbose and explanatory.",
        attributes: { ...component.attributes, cognitive_tone: "verbose explanatory" },
      }))],
    },
    {
      fixture_id: "fixture:05:policy-drift",
      primary: "policy-drift",
      expected_categories: ["policy-drift", "semantic-drift", "source-drift"],
      createPair: () => [base, updateDimension(targetBase, "Policies", (component) => ({
        ...component,
        attributes: { ...component.attributes, enforcement_level: "fail-closed", rules: [...component.attributes.rules, "deny untrusted writes"] },
      }))],
    },
    {
      fixture_id: "fixture:06:artifact-drift",
      primary: "artifact-drift",
      expected_categories: ["artifact-drift", "source-drift"],
      createPair: () => [base, updateDimension(targetBase, "Artifacts", (component) => ({
        ...component,
        attributes: { ...component.attributes, schema_format: "JSON Schema", artifact_type: "typed report" },
      }))],
    },
    {
      fixture_id: "fixture:07:state-drift",
      primary: "state-drift",
      expected_categories: ["state-drift", "source-drift"],
      createPair: () => [base, updateDimension(targetBase, "State", (component) => ({
        ...component,
        attributes: { ...component.attributes, state_scope: "session", retention_policy: "TTL 300 seconds", keys: ["current_session"] },
      }))],
    },
    {
      fixture_id: "fixture:08:adapter-drift",
      primary: "runtime-drift",
      expected_categories: ["runtime-drift", "source-drift"],
      createPair: () => [base, {
        ...updateDimension(targetBase, "Adapters", (component) => ({
          ...component,
          attributes: { ...component.attributes, protocol: "MCP stdio", connection_config: { transport: "stdio" } },
        })),
        framework: { ...targetBase.framework, default_adapter: "mcp-stdio" },
      }],
    },
    {
      fixture_id: "fixture:09:evaluator-drift",
      primary: "behavioral-drift",
      expected_categories: ["behavioral-drift", "source-drift"],
      createPair: () => [base, updateDimension(targetBase, "Verification", (component) => ({
        ...component,
        attributes: { ...component.attributes, oracle_type: "AST structural validation", assertion_rules: ["parse output AST"] },
      }))],
    },
    {
      fixture_id: "fixture:10:dependency-drift",
      primary: "runtime-drift",
      expected_categories: ["dependency-drift", "runtime-drift", "source-drift"],
      createPair: () => [base, updateDimension(targetBase, "Adapters", (component) => ({
        ...component,
        attributes: { ...component.attributes, external_dependencies: ["mcp-adapter@2.1"] },
      }))],
    },
    {
      fixture_id: "fixture:11:prompt-drift",
      primary: "trait-drift",
      expected_categories: ["trait-drift", "semantic-drift", "source-drift"],
      createPair: () => [base, updateDimension(targetBase, "Traits", (component) => ({
        ...component,
        description: "The instructions are reorganized to retain concise operational reasoning.",
      }))],
    },
    {
      fixture_id: "fixture:12:schema-drift",
      primary: "structural-drift",
      expected_categories: ["structural-drift", "operation-drift", "source-drift"],
      createPair: () => {
        const prior = targetBase.component_definitions.find((component) => component.dimension === "Operations")!;
        const novel = {
          ...prior,
          id: "cmp:synthetic-harness:root:Operations:tool-envelope-v2",
          name: "Tool output envelope v2",
          description: "Tool output now uses envelope schema version 2.",
          attributes: { ...prior.attributes, output_envelope_version: 2 },
        };
        return [base, { ...targetBase, component_definitions: [...targetBase.component_definitions, novel] }];
      },
    },
    {
      fixture_id: "fixture:13:modality-drift",
      primary: "contract-drift",
      expected_categories: ["contract-drift", "policy-drift", "semantic-drift", "source-drift"],
      createPair: () => [base, updateDimension(targetBase, "Contracts", (component) => ({
        ...component,
        normative_statement: component.normative_statement.replace("MUST", "SHOULD"),
      }))],
    },
    {
      fixture_id: "fixture:14:analyzer-basis-drift",
      primary: "basis-drift",
      expected_categories: ["basis-drift", "analyzer-drift"],
      createPair: () => [
        { ...base, basis_version: "1.1.0", analyzer_version: "1.0.1" } as unknown as CanonicalIRDocument,
        {
          ...targetBase,
          basis_version: "1.1.0",
          analyzer_version: "1.0.1",
          framework_version: { ...targetBase.framework_version, basis_version: "1.1.0", analyzer_version: "1.0.1" },
        } as unknown as CanonicalIRDocument,
      ],
    },
  ];
}
