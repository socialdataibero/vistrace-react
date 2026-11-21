import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { t } from "@/i18n";
import type { DAGEdge, DAGNode } from "@/engine/types";
import { useCanvasContextMenus } from "./useCanvasContextMenus";

const node = (id: string, type = "table", config: unknown = {}) => ({ id, type, config }) as unknown as DAGNode;

const nodes = {
  "aaaaa-1": node("aaaaa-1", "from", { tableName: "juegos" }),
  "bbbbb-2": node("bbbbb-2"),
  "ccccc-3": node("ccccc-3", "join"),
};
const edges: DAGEdge[] = [
  { id: "e-bc", fromNodeId: "bbbbb-2", toNodeId: "ccccc-3", toInputIndex: 1 },
  { id: "e-ac", fromNodeId: "aaaaa-1", toNodeId: "ccccc-3", toInputIndex: 0 },
];

function setup(overrides: Partial<Parameters<typeof useCanvasContextMenus>[0]> = {}) {
  const params: Parameters<typeof useCanvasContextMenus>[0] = {
    nodeContextMenuNodeId: null,
    frameContextMenuFrameId: null,
    edgeContextMenuEdgeId: null,
    edges,
    onRemoveEdge: vi.fn(),
    visibleNodes: nodes,
    nodePositions: {},
    getNodeWidth: () => 300,
    getSelectionScope: (nodeId?: string) => (nodeId ? [nodeId] : []),
    handleDuplicateSelection: vi.fn(),
    handleCopySelection: vi.fn(async () => {}),
    onAddNode: vi.fn(() => "new"),
    addEdge: vi.fn(),
    copyNodeLink: vi.fn(async () => {}),
    copyFrameLink: vi.fn(async () => {}),
    handleCreateFrameSelection: vi.fn(() => null),
    handleDeleteNodes: vi.fn(),
    onStartRenameFrame: vi.fn(),
    onDeleteFrame: vi.fn(),
    setSelectedFrameId: vi.fn(),
    closeMenus: vi.fn(),
    ...overrides,
  };
  return { params, ...renderHook(() => useCanvasContextMenus(params)) };
}

describe("useCanvasContextMenus — connections", () => {
  it("titles the connection menu with the display names and removes the connection", () => {
    const { params, result } = setup({ edgeContextMenuEdgeId: "e-ac" });
    expect(result.current.edgeContextMenuTitle).toBe(
      t("canvas.contextMenu.edgeTitle", { from: "juegos", to: `${t("nodes.defaultNames.join")}_ccccc` })
    );
    const [item] = result.current.edgeContextMenuItems;
    expect(item.type === "item" && item.label).toBe(t("canvas.contextMenu.removeEdge"));
    if (item.type === "item") item.onSelect();
    expect(params.onRemoveEdge).toHaveBeenCalledWith("e-ac");
    expect(params.closeMenus).toHaveBeenCalled();
  });

  it("has no connection menu without a connection", () => {
    const { result } = setup({ edgeContextMenuEdgeId: "gone" });
    expect(result.current.edgeContextMenuTitle).toBe("");
    const none = setup();
    expect(none.result.current.edgeContextMenuItems).toEqual([]);
  });

  it("the step menu lists its incoming connections by input order", () => {
    const { params, result } = setup({ nodeContextMenuNodeId: "ccccc-3" });
    const removals = result.current.nodeContextMenuItems.flatMap((item) =>
      item.type === "item" && item.label.startsWith("Quitar conexión desde") ? [item] : []
    );
    expect(removals.map((item) => item.label)).toEqual([
      t("canvas.contextMenu.removeIncomingEdge", { from: "juegos" }),
      t("canvas.contextMenu.removeIncomingEdge", { from: `${t("nodes.defaultNames.table")}_bbbbb` }),
    ]);
    removals[1].onSelect();
    expect(params.onRemoveEdge).toHaveBeenCalledWith("e-bc");
    expect(params.closeMenus).toHaveBeenCalled();
  });
});
