import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "@/i18n";
import type { DAGNode } from "@/engine/types";
import { dagStoreApi } from "@/stores/dagStore";
import { canvasStoreApi } from "@/stores/canvasStore";
import { useUIStore } from "@/stores/uiStore";
import { CODE_CHART_CONFIG } from "@/lib/nodeKinds";
import type { NodeConfig, NodeType } from "@/types/nodes";
import InfiniteCanvas from "./InfiniteCanvas";

// The real nodes layer, but it keeps the add callback InfiniteCanvas hands it, so a test can call it the
// way any caller may (with or without a preferred position).
const nodesLayer = vi.hoisted(() => ({
  onAddDownstreamNode: undefined as
    | ((type: NodeType, position?: { x: number; y: number }, config?: Partial<NodeConfig>) => string)
    | undefined,
}));
vi.mock("./CanvasNodesLayer", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./CanvasNodesLayer")>();
  const Layer = actual.default;
  return {
    default: (props: React.ComponentProps<typeof Layer>) => {
      nodesLayer.onAddDownstreamNode = props.onAddDownstreamNode;
      return <Layer {...props} />;
    },
  };
});

vi.mock("@/components/nodes/FromNode", () => ({ default: () => <div>cuerpo</div> }));
vi.mock("@/components/nodes/SQLNode", () => ({ default: () => <div>cuerpo</div> }));
vi.mock("@/components/nodes/GroupNode", () => ({ default: () => <div>cuerpo</div> }));
vi.mock("@/components/nodes/JoinNode", () => ({ default: () => <div>cuerpo</div> }));
vi.mock("@/components/nodes/TableNode", () => ({ default: () => <div>cuerpo</div> }));
vi.mock("@/components/nodes/DistinctNode", () => ({ default: () => <div>cuerpo</div> }));
vi.mock("@/components/nodes/JSNode", () => ({ default: () => <div>cuerpo</div> }));
vi.mock("@/components/nodes/ControlsNode", () => ({ default: () => <div>cuerpo</div> }));
vi.mock("@/components/nodes/PresentationNodeBody", () => ({ default: () => <div>cuerpo</div> }));
vi.mock("@/components/nodes/chart/ChartNode", () => ({ default: () => <div>cuerpo</div> }));

const IDS = ["aaaaa-1", "bbbbb-2", "ccccc-3"];

function makeNode(id: string, pageId: string): DAGNode {
  return { id, type: "table", config: {}, inputIds: [], status: "idle", result: null, pageId } as unknown as DAGNode;
}

/**
 * The real canvas inside `<main id="lienzo">`, with steps that live in the dag store: deleting a step
 * removes it from the store, so its NodeShell really unmounts (as in the app).
 */
function renderCanvas(extraProps: Partial<React.ComponentProps<typeof InfiniteCanvas>> = {}) {
  const pageId = canvasStoreApi.getState().currentPageId;
  dagStoreApi.setState({
    nodes: Object.fromEntries(IDS.map((id) => [id, makeNode(id, pageId)])),
    edges: [],
  });
  const onDeleteNode = vi.fn((nodeId: string) => dagStoreApi.getState().removeNode(nodeId));
  const nodePositions = Object.fromEntries(IDS.map((id, index) => [id, { x: 100 + index * 400, y: 50 + index * 100 }]));
  const tree = (props: Partial<React.ComponentProps<typeof InfiniteCanvas>>) => (
    <main id="lienzo" tabIndex={-1}>
      <InfiniteCanvas
        nodePositions={nodePositions}
        nodeSizes={{}}
        frames={[]}
        onNodeMove={vi.fn()}
        onNodeResize={vi.fn()}
        onDeleteNode={onDeleteNode}
        onAddNode={vi.fn(() => "nuevo")}
        onCreateFrameFromSelection={vi.fn(() => null)}
        onMoveFrame={vi.fn()}
        onDeleteFrame={vi.fn()}
        onRenameFrame={vi.fn()}
        undoCanvas={vi.fn()}
        redoCanvas={vi.fn()}
        toggleFocusMode={vi.fn()}
        persistCanvasStateNow={vi.fn()}
        {...props}
      />
    </main>
  );
  const utils = render(tree(extraProps));
  const rerenderWith = (props: Partial<React.ComponentProps<typeof InfiniteCanvas>>) =>
    utils.rerender(tree({ ...extraProps, ...props }));
  return { ...utils, onDeleteNode, rerenderWith };
}

const stepRoot = (id: string) => document.querySelector<HTMLElement>(`[data-node-id="${id}"]`);
const isSelected = (id: string) => stepRoot(id)?.classList.contains("selected") ?? false;
const focusStep = (id: string) => act(() => stepRoot(id)!.focus());

beforeEach(() => {
  dagStoreApi.setState({ nodes: {}, edges: [] });
});

afterEach(() => {
  dagStoreApi.setState({ nodes: {}, edges: [] });
});

describe("InfiniteCanvas — focus after deleting steps (never <body>)", () => {
  it("Delete on a focused step moves focus to the next step, then the previous one, then #lienzo", () => {
    renderCanvas();
    focusStep("bbbbb-2");
    fireEvent.keyDown(stepRoot("bbbbb-2")!, { key: "Delete" });
    expect(stepRoot("bbbbb-2")).toBeNull();
    expect(document.activeElement).toBe(stepRoot("ccccc-3"));
    expect(isSelected("ccccc-3")).toBe(true);

    fireEvent.keyDown(stepRoot("ccccc-3")!, { key: "Backspace" });
    expect(stepRoot("ccccc-3")).toBeNull();
    expect(document.activeElement).toBe(stepRoot("aaaaa-1"));

    fireEvent.keyDown(stepRoot("aaaaa-1")!, { key: "Delete" });
    expect(document.querySelector("[data-node-id]")).toBeNull();
    expect(document.activeElement).toBe(document.getElementById("lienzo"));
  });

  it("deleting from the step's own «Acciones» menu moves focus to the nearest remaining step", () => {
    const { onDeleteNode } = renderCanvas();
    fireEvent.click(screen.getByRole("button", { name: t("nodes.shell.actions", { name: `${t("nodes.defaultNames.table")}_aaaaa` }) }));
    const items = screen.getAllByRole("menuitem");
    expect(items[0]).toHaveFocus();
    fireEvent.click(items[items.length - 1]);
    expect(onDeleteNode).toHaveBeenCalledWith("aaaaa-1");
    expect(stepRoot("aaaaa-1")).toBeNull();
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(stepRoot("bbbbb-2"));
  });

  it("deleting from the context menu opened with Shift+F10 moves focus to the nearest remaining step", async () => {
    renderCanvas();
    focusStep("ccccc-3");
    fireEvent.keyDown(stepRoot("ccccc-3")!, { key: "F10", shiftKey: true });
    const menu = screen.getByRole("menu", { name: t("canvas.contextMenu.nodeTitle") });
    // The menu is anchored to the focused step (its top), not to another selected step.
    expect(menu.style.top).toBe("250px");
    await act(async () => {});
    const remove = screen.getByRole("menuitem", { name: t("canvas.contextMenu.deleteNode") });
    act(() => remove.focus());
    fireEvent.click(remove);
    await act(async () => {});
    expect(stepRoot("ccccc-3")).toBeNull();
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(stepRoot("bbbbb-2"));
  });

  it("selects a step that gets keyboard focus even with the hand tool, so Delete acts on that step", () => {
    const { onDeleteNode } = renderCanvas();
    // Select A with the pointer, switch to the hand tool, then Tab to B.
    fireEvent.click(stepRoot("aaaaa-1")!);
    expect(isSelected("aaaaa-1")).toBe(true);
    fireEvent.keyDown(document.body, { key: "h" });
    focusStep("bbbbb-2");
    expect(isSelected("bbbbb-2")).toBe(true);
    expect(isSelected("aaaaa-1")).toBe(false);
    // A pointer click in hand mode still does not select.
    fireEvent.click(stepRoot("ccccc-3")!);
    expect(isSelected("ccccc-3")).toBe(false);
    fireEvent.keyDown(stepRoot("bbbbb-2")!, { key: "Delete" });
    expect(onDeleteNode).toHaveBeenCalledTimes(1);
    expect(onDeleteNode).toHaveBeenCalledWith("bbbbb-2");
  });

  it("Escape clears the selection and moves focus from the step to the canvas", () => {
    renderCanvas();
    focusStep("aaaaa-1");
    expect(isSelected("aaaaa-1")).toBe(true);
    fireEvent.keyDown(stepRoot("aaaaa-1")!, { key: "Escape" });
    expect(isSelected("aaaaa-1")).toBe(false);
    expect(document.activeElement).toBe(document.getElementById("lienzo"));
  });
});

describe("InfiniteCanvas — reveal request from the bottom toolbar", () => {
  // An earlier test leaves the hand tool active in the shared ui store; clicks select only with the select tool.
  beforeEach(() => {
    const { result, unmount } = renderHook(() => useUIStore((state) => state.setActiveTool));
    act(() => result.current("select"));
    unmount();
  });

  it("makes the requested step the single selected step, once per request", () => {
    const { rerenderWith } = renderCanvas();
    fireEvent.click(stepRoot("aaaaa-1")!);
    fireEvent.click(stepRoot("bbbbb-2")!, { shiftKey: true });
    expect(isSelected("aaaaa-1") && isSelected("bbbbb-2")).toBe(true);

    const request = { nodeId: "ccccc-3", token: 1, select: true };
    rerenderWith({ revealRequest: request });
    expect(["aaaaa-1", "bbbbb-2", "ccccc-3"].map(isSelected)).toEqual([false, false, true]);

    // The person selects something else: the same request does not take the selection back.
    fireEvent.click(stepRoot("aaaaa-1")!);
    rerenderWith({ revealRequest: { ...request } });
    expect(["aaaaa-1", "ccccc-3"].map(isSelected)).toEqual([true, false]);
  });

  it("selects nothing in presentation mode or for a request without select", () => {
    const { rerenderWith } = renderCanvas();
    rerenderWith({ revealRequest: { nodeId: "ccccc-3", token: 1 } });
    expect(isSelected("ccccc-3")).toBe(false);
    rerenderWith({ presentationMode: true, revealRequest: { nodeId: "ccccc-3", token: 2, select: true } });
    expect(isSelected("ccccc-3")).toBe(false);
  });
});

describe("InfiniteCanvas — adding a step keeps the palette item's config", () => {
  beforeEach(() => {
    const { result, unmount } = renderHook(() => useUIStore((state) => state.setActiveTool));
    act(() => result.current("select"));
    unmount();
  });

  it("the «+» menu of a step reaches onAddNode with «Crear gráfica desde código»'s config", () => {
    vi.useFakeTimers();
    try {
      const onAddNode = vi.fn(() => "nuevo");
      renderCanvas({ onAddNode });
      fireEvent.click(screen.getByRole("button", { name: t("nodes.shell.addNext", { name: `${t("nodes.defaultNames.table")}_aaaaa` }) }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Crear gráfica desde código" }));
      expect(onAddNode).toHaveBeenCalledWith("chart", expect.objectContaining({ x: expect.any(Number), y: expect.any(Number) }), CODE_CHART_CONFIG);
    } finally {
      vi.useRealTimers();
    }
  });

  it("passes the config through with a preferred position and without one", () => {
    const onAddNode = vi.fn(() => "nuevo");
    renderCanvas({ onAddNode });
    const add = nodesLayer.onAddDownstreamNode!;
    expect(add("chart", { x: 5000, y: 5000 }, CODE_CHART_CONFIG)).toBe("nuevo");
    expect(onAddNode).toHaveBeenLastCalledWith("chart", { x: 5000, y: 5000 }, CODE_CHART_CONFIG);
    expect(add("chart", undefined, CODE_CHART_CONFIG)).toBe("nuevo");
    expect(onAddNode).toHaveBeenLastCalledWith("chart", undefined, CODE_CHART_CONFIG);
  });
});
