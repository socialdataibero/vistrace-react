import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import type { DAGNode } from "@/engine/types";
import { useCanvasSelection } from "./useCanvasSelection";

const node = (id: string) => ({ id, type: "sql", pageId: "p1", config: {} }) as unknown as DAGNode;

/** The steps on view live in state, as in the app: a step added in the same tick is not in them yet. */
function useHarness() {
  const [nodes, setNodes] = useState<Record<string, DAGNode>>({ a: node("a") });
  const [selectedNodeId, setSelectedNode] = useState<string | null>(null);
  const selection = useCanvasSelection({
    selectedNodeId,
    setSelectedNode,
    visibleNodes: nodes,
    visibleFrames: [],
    nodePositions: {},
    nodeSizes: {},
    getNodeWidth: () => 300,
    getNodeHeight: () => 200,
  });
  return { ...selection, addNode: (id: string) => setNodes((prev) => ({ ...prev, [id]: node(id) })) };
}

describe("useCanvasSelection", () => {
  it("selects a step that is added in the same tick as the selection", () => {
    const { result } = renderHook(useHarness);
    act(() => {
      result.current.addNode("b");
      result.current.setNodeSelection(["b"]);
    });
    expect(result.current.selectedNodeIds).toEqual(["b"]);
  });

  it("selects several new steps, and the original with them", () => {
    const { result } = renderHook(useHarness);
    act(() => {
      result.current.addNode("b");
      result.current.addNode("c");
      result.current.setNodeSelection(["a", "b", "c"]);
    });
    expect(result.current.selectedNodeIds).toEqual(["a", "b", "c"]);
  });

  it("leaves out a step that does not exist when it reads the selection", () => {
    const { result } = renderHook(useHarness);
    act(() => {
      result.current.addNode("b");
      result.current.setNodeSelection(["a", "gone", "b"]);
    });
    expect(result.current.selectedNodeIds).toEqual(["a", "b"]);
  });
});
