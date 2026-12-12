import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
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
    getSelectionScope: (nodeId?: string) => (nodeId ? [nodeId] : []),
    handleDuplicateSelection: vi.fn(),
    handleCopySelection: vi.fn(async () => {}),
    addDownstreamNode: vi.fn(() => "new"),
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

describe("useCanvasContextMenus — «Crear gráfica» and «Ver tabla» from a step", () => {
  const item = (items: ReturnType<typeof useCanvasContextMenus>["nodeContextMenuItems"], label: string) => {
    const found = items.find((candidate) => candidate.type === "item" && candidate.label === label);
    if (!found || found.type !== "item") throw new Error(`no item ${label}`);
    return found;
  };

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ["chart", t("nodeTypes.types.chart.label")],
    ["table", t("nodeTypes.types.table.label")],
  ])("places a %s from the step through the shared rule, then connects it after 50 ms", (type, label) => {
    vi.useFakeTimers();
    const { params, result } = setup({
      nodeContextMenuNodeId: "bbbbb-2",
      nodePositions: { "bbbbb-2": { x: 10, y: 20 } },
    });
    item(result.current.nodeContextMenuItems, label).onSelect();
    expect(params.addDownstreamNode).toHaveBeenCalledTimes(1);
    expect(params.addDownstreamNode).toHaveBeenCalledWith("bbbbb-2", type);
    expect(params.closeMenus).toHaveBeenCalled();
    expect(params.addEdge).not.toHaveBeenCalled();
    vi.advanceTimersByTime(50);
    expect(params.addEdge).toHaveBeenCalledWith("bbbbb-2", "new");
  });

  it("creates nothing from a step without a position (early exit kept)", () => {
    vi.useFakeTimers();
    const { params, result } = setup({ nodeContextMenuNodeId: "bbbbb-2", nodePositions: {} });
    item(result.current.nodeContextMenuItems, t("nodeTypes.types.chart.label")).onSelect();
    vi.advanceTimersByTime(50);
    expect(params.addDownstreamNode).not.toHaveBeenCalled();
    expect(params.addEdge).not.toHaveBeenCalled();
    expect(params.closeMenus).toHaveBeenCalled();
  });
});

describe("useCanvasContextMenus — the other end of the connections (U12)", () => {
  const JOIN = `${t("nodes.defaultNames.join")}_ccccc`;

  it("the step menu lists its outgoing connections, naming the input of a step with two", () => {
    const { params, result } = setup({ nodeContextMenuNodeId: "bbbbb-2" });
    const outgoing = result.current.nodeContextMenuItems.flatMap((item) =>
      item.type === "item" && item.label.startsWith("Quitar conexión hacia") ? [item] : []
    );
    expect(outgoing.map((item) => item.label)).toEqual([t("canvas.contextMenu.removeOutgoingEdgeInput", { to: JOIN, n: 2 })]);
    outgoing[0].onSelect();
    expect(params.onRemoveEdge).toHaveBeenCalledWith("e-bc");
    expect(params.closeMenus).toHaveBeenCalled();
  });
});

describe("useCanvasContextMenus — «Conectar con…» (U12)", () => {
  const labelsOf = (items: ReturnType<typeof useCanvasContextMenus>["nodeContextMenuItems"]) =>
    items.flatMap((item) => (item.type === "item" ? [item.label] : []));
  const targets = [
    { nodeId: "bbbbb-2", inputIndex: 0, inputCount: 1, replacesFromNodeId: null },
    { nodeId: "ccccc-3", inputIndex: 0, inputCount: 2, replacesFromNodeId: "bbbbb-2" },
    { nodeId: "ccccc-3", inputIndex: 1, inputCount: 2, replacesFromNodeId: null },
  ];
  const JOIN = `${t("nodes.defaultNames.join")}_ccccc`;
  const TABLE = `${t("nodes.defaultNames.table")}_bbbbb`;

  it("offers «Conectar con…» only for one step with somewhere to connect, and it opens the list without closing the menu", () => {
    const onOpenConnectView = vi.fn();
    const { params, result } = setup({ nodeContextMenuNodeId: "aaaaa-1", connectTargets: targets, onOpenConnectView });
    const item = result.current.nodeContextMenuItems.find(
      (candidate) => candidate.type === "item" && candidate.label === t("canvas.contextMenu.connectTo")
    );
    if (!item || item.type !== "item") throw new Error("no «Conectar con…»");
    item.onSelect();
    expect(onOpenConnectView).toHaveBeenCalledTimes(1);
    expect(params.closeMenus).not.toHaveBeenCalled();

    const none = setup({ nodeContextMenuNodeId: "aaaaa-1", connectTargets: [], onOpenConnectView });
    expect(labelsOf(none.result.current.nodeContextMenuItems)).not.toContain(t("canvas.contextMenu.connectTo"));
    const selection = setup({
      nodeContextMenuNodeId: "aaaaa-1",
      connectTargets: targets,
      onOpenConnectView,
      getSelectionScope: () => ["aaaaa-1", "bbbbb-2"],
    });
    expect(labelsOf(selection.result.current.nodeContextMenuItems)).not.toContain(t("canvas.contextMenu.connectTo"));
  });

  it("the connect view is titled with the step and lists each target input with what it would replace", () => {
    const onConnect = vi.fn();
    const { result } = setup({
      nodeContextMenuNodeId: "aaaaa-1",
      nodeContextMenuView: "connect",
      connectTargets: targets,
      onConnect,
    });
    expect(result.current.nodeContextMenuTitle).toBe(t("canvas.connect.title", { from: "juegos" }));
    expect(labelsOf(result.current.nodeContextMenuItems)).toEqual([
      TABLE,
      t("canvas.connect.targetLeftReplaces", { to: JOIN, old: TABLE }),
      t("canvas.connect.targetRight", { to: JOIN }),
    ]);
    const last = result.current.nodeContextMenuItems[2];
    if (last.type === "item") last.onSelect();
    expect(onConnect).toHaveBeenCalledWith("aaaaa-1", "ccccc-3", 1);
  });
});
