import type { EpistemicGraph } from "../src/graph/epistemic-graph.js";
import type { Node } from "../src/core/schemas/nodes.js";
import type { EpistemicEdge } from "../src/core/schemas/edges.js";
import type { ProductContextBundle, ExtractManifest } from "./extract-product-context.d.mts";
import type { SynthesizeProductGraphResult } from "./synthesize-product-graph.d.mts";

export interface LifecycleOptions {
  workspace?: string;
  fullRebuild?: boolean;
  manifest?: string;
  storageRoot?: string;
  output?: string;
  since?: string;
  until?: string;
  limit?: number;
  viz?: boolean;
}

export interface RunProductLifecycleResult {
  workspace: string;
  bundle: ProductContextBundle;
  synthesisResult: SynthesizeProductGraphResult;
  graph: EpistemicGraph;
  nodes: Node[];
  edges: EpistemicEdge[];
  manifest: ExtractManifest;
  vizPath?: string;
}

export function parseLifecycleArgs(args?: string[]): LifecycleOptions;

export function runProductLifecycle(
  options?: LifecycleOptions
): Promise<RunProductLifecycleResult>;
