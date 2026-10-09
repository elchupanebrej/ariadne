import type { EpistemicGraph } from "../src/graph/epistemic-graph.js";
import type { Node } from "../src/core/schemas/nodes.js";
import type { EpistemicEdge } from "../src/core/schemas/edges.js";
import type { GraphEvent } from "../src/graph/domain.js";
import type { ProductContextBundle, ExtractManifest } from "./extract-product-context.d.mts";

export interface TransformedGraphResult {
  nodes: Node[];
  edges: EpistemicEdge[];
  events: GraphEvent[];
}

export interface SynthesizeProductGraphResult {
  graph: EpistemicGraph;
  nodes: Node[];
  edges: EpistemicEdge[];
  events: GraphEvent[];
  manifest: ExtractManifest;
}

export interface SynthesizerCliOptions {
  input: string;
  workspace: string;
  storageRoot?: string;
  manifest?: string;
}

export function slugify(text: string): string;

export function getBackingTestFile(evdNode: any): string | null;

export function updateExtractionManifest(
  workspace: string,
  bundle: ProductContextBundle,
  manifestPath?: string | null
): ExtractManifest;

export function parseArgs(args?: string[]): SynthesizerCliOptions;

export function transformContextBundle(
  bundle: ProductContextBundle
): TransformedGraphResult;

export function synthesizeProductGraph(
  contextBundle: ProductContextBundle | string,
  storageRoot?: string,
  options?: { workspace?: string; manifestPath?: string; manifest?: string }
): Promise<SynthesizeProductGraphResult>;

