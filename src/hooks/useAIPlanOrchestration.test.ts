import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dagStoreApi } from "@/stores/dagStore";
import type { AIGraphPlan } from "@/lib/aiGraph";
import { useAIPlanOrchestration } from "./useAIPlanOrchestration";

const originalExecuteAll = dagStoreApi.getState().executeAll;

beforeEach(() => {
  dagStoreApi.setState({ nodes: {}, edges: [], executeAll: vi.fn(async () => {}) });
});

afterEach(() => {
  dagStoreApi.setState({ nodes: {}, edges: [], executeAll: originalExecuteAll });
});

function renderPlanHook() {
  const setSelectedNode = vi.fn();
  const onRevealNode = vi.fn();
  const { result } = renderHook(() =>
    useAIPlanOrchestration({
      addNode: (type, config, pageId) => dagStoreApi.getState().addNode(type, config as never, pageId),
      currentPageId: "p1",
      nodePositions: {},
      nodeSizes: {},
      selectedNodeId: null,
      tables: [],
      setNodePositions: vi.fn(),
      setSelectedNode,
      onRevealNode,
    })
  );
  return { apply: result.current, setSelectedNode, onRevealNode };
}

const plan = (focusNodeId?: string): AIGraphPlan => ({
  summary: "",
  warnings: [],
  focusNodeId,
  nodes: [
    { id: "a", type: "from", config: { tableName: "ventas", filters: [] } },
    { id: "b", type: "table", config: { hiddenColumns: [] } },
    { id: "c", type: "table", config: { hiddenColumns: [] } },
  ],
  edges: [
    { from: "a", to: "b", toInputIndex: 0 },
    { from: "a", to: "c", toInputIndex: 0 },
  ],
});

describe("useAIPlanOrchestration — reveal", () => {
  it("reveals the step it selects (the plan's focus step), after selecting it", async () => {
    const { apply, setSelectedNode, onRevealNode } = renderPlanHook();
    await act(async () => {
      await apply(plan("b"));
    });
    const selected = setSelectedNode.mock.calls.at(-1)?.[0];
    expect(dagStoreApi.getState().nodes[selected]?.type).toBe("table");
    expect(onRevealNode).toHaveBeenCalledTimes(1);
    expect(onRevealNode).toHaveBeenCalledWith(selected);
    expect(onRevealNode.mock.invocationCallOrder[0]).toBeGreaterThan(setSelectedNode.mock.invocationCallOrder.at(-1)!);
  });

  it("falls back to the last planned step, as the selection does", async () => {
    const { apply, setSelectedNode, onRevealNode } = renderPlanHook();
    await act(async () => {
      await apply(plan());
    });
    expect(onRevealNode).toHaveBeenCalledWith(setSelectedNode.mock.calls.at(-1)?.[0]);
  });

  it("reveals nothing for an empty plan", async () => {
    const { apply, onRevealNode } = renderPlanHook();
    await act(async () => {
      await apply({ summary: "", warnings: [], nodes: [], edges: [] });
    });
    expect(onRevealNode).not.toHaveBeenCalled();
  });
});
