import type { DAGEdge, DAGNode } from "@/engine/types";
import { getDownstreamNodes } from "@/engine/dag";
import { getInputPortCount } from "@/lib/inputPorts";

/** One input of a step that another step can be connected to from the step menu. */
export interface ConnectTarget {
  nodeId: string;
  /** 0-based input of the target. */
  inputIndex: number;
  /** How many inputs the target has (1, or 2 for «Unir tablas»). */
  inputCount: number;
  /** Step whose connection into this input would be replaced; null when the input is free. */
  replacesFromNodeId: string | null;
}

interface ListConnectTargetsParams {
  sourceId: string;
  /** The steps on view (current page), in the order the canvas renders them. */
  nodes: Record<string, DAGNode>;
  /** Every connection of the analysis (the store checks cycles against all of them). */
  edges: DAGEdge[];
}

/**
 * Where `sourceId` can be connected: every other step on view that takes an input, one entry per input.
 * Left out: a step that would close a cycle (the store refuses it) and an input that already receives
 * this same step. Same order as `nodes` (the order Tab visits the steps), then by input.
 */
export function listConnectTargets({ sourceId, nodes, edges }: ListConnectTargetsParams): ConnectTarget[] {
  if (!nodes[sourceId]) return [];
  const targets: ConnectTarget[] = [];
  for (const [nodeId, node] of Object.entries(nodes)) {
    if (nodeId === sourceId) continue;
    const inputCount = getInputPortCount(node.type);
    if (inputCount === 0) continue;
    if (getDownstreamNodes(nodeId, edges).has(sourceId)) continue;
    for (let inputIndex = 0; inputIndex < inputCount; inputIndex += 1) {
      const existing = edges.find((edge) => edge.toNodeId === nodeId && edge.toInputIndex === inputIndex);
      if (existing?.fromNodeId === sourceId) continue;
      targets.push({
        nodeId,
        inputIndex,
        inputCount,
        replacesFromNodeId: existing && nodes[existing.fromNodeId] ? existing.fromNodeId : null,
      });
    }
  }
  return targets;
}
