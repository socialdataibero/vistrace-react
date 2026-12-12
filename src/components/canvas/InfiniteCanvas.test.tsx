import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "@/i18n";
import type { DAGNode } from "@/engine/types";
import { dagStoreApi } from "@/stores/dagStore";
import { canvasStoreApi } from "@/stores/canvasStore";
import { useUIStore } from "@/stores/uiStore";
import { CODE_CHART_CONFIG } from "@/lib/nodeKinds";
import { getDefaultNodeConfig } from "@/lib/nodeConfig";
import type { NodeConfig, NodeType } from "@/types/nodes";
import { getCanvasNodeHeight } from "@/lib/canvasLayout";
import InfiniteCanvas from "./InfiniteCanvas";

// The real nodes layer, but it keeps the add callback InfiniteCanvas hands it, so a test can call it the
// way the «+» of a step does (from a source step, with or without a config).
const nodesLayer = vi.hoisted(() => ({
  onAddDownstreamNode: undefined as
    | ((sourceNodeId: string, type: NodeType, config?: Partial<NodeConfig>) => string)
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
      // W16: 96 right of the first table, moved down below the second and third (250 + 377 + 48).
      expect(onAddNode).toHaveBeenCalledWith("chart", { x: 516, y: 675 }, CODE_CHART_CONFIG);
    } finally {
      vi.useRealTimers();
    }
  });

  it("places from the source step and passes the config through", () => {
    const onAddNode = vi.fn(() => "nuevo");
    renderCanvas({ onAddNode });
    const add = nodesLayer.onAddDownstreamNode!;
    expect(add("aaaaa-1", "chart", CODE_CHART_CONFIG)).toBe("nuevo");
    expect(onAddNode).toHaveBeenLastCalledWith("chart", { x: 516, y: 675 }, CODE_CHART_CONFIG);
    // A source has no input: it starts a new flow below everything (min x 100, 250 + 377 + 160).
    expect(add("aaaaa-1", "from")).toBe("nuevo");
    expect(onAddNode).toHaveBeenLastCalledWith("from", { x: 100, y: 787 }, undefined);
  });
});

describe("InfiniteCanvas — where a step added from the canvas goes (shared placement rule)", () => {
  // The three tables of renderCanvas: (100, 50), (500, 150), (900, 250), each counted 320 × 377 (the
  // table's floor; jsdom measures nothing).
  const TABLES = [
    { x: 100, y: 50, width: 320, height: 377 },
    { x: 500, y: 150, width: 320, height: 377 },
    { x: 900, y: 250, width: 320, height: 377 },
  ];
  const takenByTable = (point: { x: number; y: number }, size: { width: number; height: number }) =>
    TABLES.some((table) =>
      point.x < table.x + table.width + 48 && table.x < point.x + size.width + 48 &&
      point.y < table.y + table.height + 48 && table.y < point.y + size.height + 48
    );

  beforeEach(() => {
    const { result, unmount } = renderHook(() => useUIStore((state) => state.setActiveTool));
    act(() => result.current("select"));
    unmount();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /**
   * A canvas that remembers what it adds: onAddNode puts a real step in the store and its position in
   * `positions`; `sync()` hands the positions back to the canvas so the next action sees the new step.
   */
  function renderRemembering(extraProps: Partial<React.ComponentProps<typeof InfiniteCanvas>> = {}) {
    const pageId = canvasStoreApi.getState().currentPageId;
    let positions: Record<string, { x: number; y: number }> = Object.fromEntries(
      IDS.map((id, index) => [id, { x: 100 + index * 400, y: 50 + index * 100 }])
    );
    const onAddNode = vi.fn((type: NodeType, position?: { x: number; y: number }, _config?: Partial<NodeConfig>) => {
      void _config;
      const id = dagStoreApi.getState().addNode(type, getDefaultNodeConfig(type), pageId);
      if (position) positions = { ...positions, [id]: position };
      return id;
    });
    const utils = renderCanvas({ ...extraProps, nodePositions: positions, onAddNode });
    const sync = () => utils.rerenderWith({ nodePositions: positions, onAddNode });
    return { ...utils, onAddNode, sync };
  }

  const openStepMenu = async (id: string) => {
    focusStep(id);
    fireEvent.keyDown(stepRoot(id)!, { key: "F10", shiftKey: true });
    await act(async () => {});
  };

  it("the step menu «Crear gráfica» places right of the step, below what is in the way, and connects after 50 ms", async () => {
    vi.useFakeTimers();
    const { onAddNode } = renderRemembering();
    await openStepMenu("aaaaa-1");
    fireEvent.click(screen.getByRole("menuitem", { name: t("nodeTypes.types.chart.label") }));
    expect(onAddNode).toHaveBeenCalledTimes(1);
    expect(onAddNode).toHaveBeenCalledWith("chart", { x: 516, y: 675 }, undefined);
    expect(screen.queryByRole("menu")).toBeNull();
    const newId = onAddNode.mock.results[0].value as string;
    expect(dagStoreApi.getState().edges).toEqual([]);
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(dagStoreApi.getState().edges).toEqual([
      expect.objectContaining({ fromNodeId: "aaaaa-1", toNodeId: newId, toInputIndex: 0 }),
    ]);
  });

  it("the step menu «Ver tabla» uses the same rule (no extra offset): blocked only by the second table", async () => {
    vi.useFakeTimers();
    const { onAddNode } = renderRemembering();
    await openStepMenu("aaaaa-1");
    fireEvent.click(screen.getByRole("menuitem", { name: t("nodeTypes.types.table.label") }));
    // W16b: 150 + 377 + 48.
    expect(onAddNode).toHaveBeenCalledWith("table", { x: 516, y: 575 }, undefined);
  });

  it("the «+» of a step connects the new step after 50 ms, but never a «Fuente de datos»", () => {
    vi.useFakeTimers();
    const { onAddNode, sync } = renderRemembering();
    const plus = () => screen.getByRole("button", { name: t("nodes.shell.addNext", { name: `${t("nodes.defaultNames.table")}_aaaaa` }) });
    fireEvent.click(plus());
    fireEvent.click(screen.getByRole("menuitem", { name: t("nodeTypes.types.table.label") }));
    expect(onAddNode).toHaveBeenLastCalledWith("table", { x: 516, y: 575 }, undefined);
    const tableId = onAddNode.mock.results[0].value as string;
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(dagStoreApi.getState().edges).toEqual([
      expect.objectContaining({ fromNodeId: "aaaaa-1", toNodeId: tableId, toInputIndex: 0 }),
    ]);

    sync();
    fireEvent.click(plus());
    fireEvent.click(screen.getByRole("menuitem", { name: t("nodeTypes.types.from.label") }));
    // The new table (516, 575) ends at 952: the source starts 160 below it, at the page's left margin.
    expect(onAddNode).toHaveBeenLastCalledWith("from", { x: 100, y: 1112 }, undefined);
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(dagStoreApi.getState().edges).toHaveLength(1);
  });

  it("a letter shortcut twice: same x, the second below the first, neither on a table", () => {
    const { onAddNode, sync } = renderRemembering();
    // jsdom: pan (0, 0), zoom 1 and an empty visible area, so the centre is (400, 300) and the
    // shortcut's preferred point is (400 − 160, 300 − 100) = (240, 200).
    expect(document.querySelector<HTMLElement>(".canvas-bg")!.style.backgroundPosition).toBe("0px 0px");
    fireEvent.keyDown(document.body, { key: "f" });
    sync();
    fireEvent.keyDown(document.body, { key: "f" });
    expect(onAddNode).toHaveBeenCalledTimes(2);
    const [first, second] = onAddNode.mock.calls.map((call) => call[1]!);
    expect(first).toEqual({ x: 240, y: 575 }); // below the first two tables: 150 + 377 + 48
    expect(second.x).toBe(first.x);
    expect(second.y).toBeGreaterThanOrEqual(first.y + 436 + 48);
    expect(second).toEqual({ x: 240, y: 1059 });
    const sourceSize = { width: 320, height: 436 };
    expect(takenByTable(first, sourceSize) || takenByTable(second, sourceSize)).toBe(false);
    expect(dagStoreApi.getState().edges).toEqual([]);
  });

  it("the «A» menu places at a free point; the right-click menu keeps the clicked point", () => {
    const { onAddNode } = renderRemembering();
    fireEvent.keyDown(document.body, { key: "a" });
    fireEvent.click(screen.getByRole("menuitem", { name: t("nodeTypes.types.sql.label") }));
    const atFreePoint = onAddNode.mock.calls.at(-1)!;
    expect(atFreePoint[0]).toBe("sql");
    expect(atFreePoint[1]).toEqual({ x: 240, y: 575 });
    expect(takenByTable(atFreePoint[1]!, { width: 320, height: 547 })).toBe(false);

    // Right click on the empty canvas at (150, 100): on top of the first table, kept exactly.
    fireEvent.mouseDown(document.querySelector(".canvas-bg")!, { button: 2, clientX: 150, clientY: 100 });
    fireEvent.click(screen.getByRole("menuitem", { name: t("nodeTypes.types.table.label") }));
    const atClick = onAddNode.mock.calls.at(-1)!;
    expect(atClick[0]).toBe("table");
    expect(atClick[1]).toEqual({ x: 150, y: 100 });
    expect(dagStoreApi.getState().edges).toEqual([]);
  });

  it("in presentation mode no step shows the «+»", () => {
    const { rerenderWith } = renderCanvas();
    expect(screen.getAllByRole("button", { name: /^Agregar paso después de/ })).toHaveLength(3);
    rerenderWith({ presentationMode: true });
    expect(screen.queryAllByRole("button", { name: /^Agregar paso después de/ })).toHaveLength(0);
  });
});

describe("InfiniteCanvas — a connection can be picked and removed", () => {
  const EDGES = [
    { id: "e-ab", fromNodeId: "aaaaa-1", toNodeId: "bbbbb-2", toInputIndex: 0 },
    { id: "e-bc", fromNodeId: "bbbbb-2", toNodeId: "ccccc-3", toInputIndex: 0 },
  ];
  const NAME_A = `${t("nodes.defaultNames.table")}_aaaaa`;
  const NAME_B = `${t("nodes.defaultNames.table")}_bbbbb`;
  const NAME_C = `${t("nodes.defaultNames.table")}_ccccc`;

  const hit = (id: string) => document.querySelector<SVGPathElement>(`[data-edge-hit="${id}"]`)!;
  const drawn = (id: string) => document.querySelector<SVGPathElement>(`[data-edge-id="${id}"]`)!;
  const edgeIds = () => dagStoreApi.getState().edges.map((edge) => edge.id);

  beforeEach(() => {
    const { result, unmount } = renderHook(() => useUIStore((state) => state.setActiveTool));
    act(() => result.current("select"));
    unmount();
  });

  function renderWithEdges(extraProps: Partial<React.ComponentProps<typeof InfiniteCanvas>> = {}) {
    const utils = renderCanvas(extraProps);
    act(() => dagStoreApi.setState({ edges: EDGES }));
    return utils;
  }

  it("draws an invisible hit path per connection, none in presentation mode", () => {
    const { rerenderWith } = renderWithEdges();
    expect(hit("e-ab")).toBeTruthy();
    expect(hit("e-bc")).toBeTruthy();
    expect(hit("e-ab").getAttribute("stroke-width")).toBe("12");
    expect(hit("e-ab").style.pointerEvents).toBe("stroke");
    rerenderWith({ presentationMode: true });
    expect(document.querySelector("[data-edge-hit]")).toBeNull();
  });

  it("a click selects the connection (highlighted, arrowhead in the same state) and clears the steps", () => {
    renderWithEdges();
    fireEvent.click(stepRoot("aaaaa-1")!);
    expect(isSelected("aaaaa-1")).toBe(true);
    fireEvent.click(hit("e-ab"));
    expect(drawn("e-ab").getAttribute("data-edge-state")).toBe("selected");
    expect(drawn("e-ab").getAttribute("marker-end")).toBe("url(#arrowhead-selected)");
    expect(drawn("e-bc").getAttribute("data-edge-state")).toBe("idle");
    expect(isSelected("aaaaa-1")).toBe(false);
  });

  it("the hit paths come after the frames and before the steps, so a frame never covers a connection", () => {
    const pageId = canvasStoreApi.getState().currentPageId;
    const frame = { id: "f1", pageId, name: "Marco", x: 0, y: 0, width: 900, height: 400, nodeIds: IDS };
    renderWithEdges({ frames: [frame] });
    const frameEl = document.querySelector(".canvas-frame")!;
    const follows = (earlier: Element, later: Element) =>
      Boolean(earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(frameEl).toBeTruthy();
    expect(follows(frameEl, hit("e-ab"))).toBe(true);
    expect(follows(hit("e-ab"), stepRoot("aaaaa-1")!)).toBe(true);
    expect(follows(drawn("e-ab"), frameEl)).toBe(true);
  });

  it("a connection removed while hovered does not come back drawn as hovered after undo", () => {
    renderWithEdges();
    fireEvent.mouseEnter(hit("e-ab"));
    fireEvent.click(hit("e-ab"));
    fireEvent.keyDown(document.body, { key: "Delete" });
    expect(drawn("e-ab")).toBeNull();
    act(() => dagStoreApi.setState({ edges: EDGES }));
    expect(drawn("e-ab").getAttribute("data-edge-state")).toBe("idle");
  });

  it("announces again when the same connection is removed a second time", () => {
    renderWithEdges();
    const region = () => document.querySelector('p[role="status"]')!;
    const observer = new MutationObserver(() => {});
    observer.observe(region(), { childList: true, subtree: true, characterData: true });
    const remove = () => {
      fireEvent.click(hit("e-ab"));
      fireEvent.keyDown(document.body, { key: "Delete" });
      return observer.takeRecords().filter((record) => record.addedNodes.length > 0).length;
    };
    expect(remove()).toBeGreaterThan(0);
    act(() => dagStoreApi.setState({ edges: EDGES }));
    expect(remove()).toBeGreaterThan(0);
    expect(region().textContent).toBe(t("canvas.edge.removed", { from: NAME_A, to: NAME_B }));
    observer.disconnect();
  });

  it("hovering a connection highlights it", () => {
    renderWithEdges();
    fireEvent.mouseEnter(hit("e-ab"));
    expect(drawn("e-ab").getAttribute("data-edge-state")).toBe("hover");
    fireEvent.mouseLeave(hit("e-ab"));
    expect(drawn("e-ab").getAttribute("data-edge-state")).toBe("idle");
  });

  it("a press on a connection starts neither a marquee nor a pan (the empty canvas does)", () => {
    renderWithEdges();
    const bg = document.querySelector<HTMLElement>(".canvas-bg")!;
    fireEvent.mouseDown(hit("e-ab"), { button: 0, clientX: 40, clientY: 40 });
    fireEvent.mouseMove(bg, { clientX: 200, clientY: 200 });
    expect(document.querySelector(".selection-marquee")).toBeNull();
    fireEvent.mouseUp(bg);
    fireEvent.mouseDown(hit("e-ab"), { button: 1 });
    expect(bg.style.cursor).not.toBe("grabbing");
    fireEvent.mouseUp(bg);

    // Control: the same presses on the empty canvas do start them.
    fireEvent.mouseDown(bg, { button: 0, clientX: 40, clientY: 40 });
    fireEvent.mouseMove(bg, { clientX: 200, clientY: 200 });
    expect(document.querySelector(".selection-marquee")).not.toBeNull();
    fireEvent.mouseUp(bg);
    fireEvent.mouseDown(bg, { button: 1 });
    expect(bg.style.cursor).toBe("grabbing");
    fireEvent.mouseUp(bg);
  });

  it("Delete and Backspace remove the picked connection from the store and never a step", () => {
    const { onDeleteNode } = renderWithEdges();
    fireEvent.click(hit("e-ab"));
    fireEvent.keyDown(document.body, { key: "Delete" });
    expect(edgeIds()).toEqual(["e-bc"]);
    expect(onDeleteNode).not.toHaveBeenCalled();
    expect(Object.keys(dagStoreApi.getState().nodes)).toHaveLength(3);

    fireEvent.click(hit("e-bc"));
    fireEvent.keyDown(document.body, { key: "Backspace" });
    expect(edgeIds()).toEqual([]);
    expect(onDeleteNode).not.toHaveBeenCalled();
  });

  it("announces the removal politely", () => {
    renderWithEdges();
    fireEvent.click(hit("e-ab"));
    fireEvent.keyDown(document.body, { key: "Delete" });
    const status = screen.getByText(t("canvas.edge.removed", { from: NAME_A, to: NAME_B })).parentElement!;
    expect(status).toHaveAttribute("role", "status");
    expect(status).toHaveAttribute("aria-live", "polite");
  });

  it("Delete does nothing to the connection while focus is in an editing field", () => {
    renderWithEdges();
    fireEvent.click(hit("e-ab"));
    const field = document.createElement("input");
    document.body.appendChild(field);
    field.focus();
    fireEvent.keyDown(field, { key: "Delete" });
    expect(edgeIds()).toEqual(["e-ab", "e-bc"]);
    field.remove();
  });

  it("Escape, a click on the empty canvas, and a click on a step clear the selection", () => {
    renderWithEdges();
    const state = () => drawn("e-ab").getAttribute("data-edge-state");
    fireEvent.click(hit("e-ab"));
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(state()).toBe("idle");

    fireEvent.click(hit("e-ab"));
    fireEvent.mouseDown(document.querySelector(".canvas-bg")!, { button: 0 });
    expect(state()).toBe("idle");

    fireEvent.click(hit("e-ab"));
    fireEvent.mouseDown(stepRoot("ccccc-3")!, { button: 0 });
    expect(state()).toBe("idle");
    // With nothing picked, Delete removes no connection.
    fireEvent.keyDown(document.body, { key: "Delete" });
    expect(edgeIds()).toEqual(["e-ab", "e-bc"]);
  });

  it("the selection ends when the connection disappears", () => {
    renderWithEdges();
    fireEvent.click(hit("e-ab"));
    act(() => dagStoreApi.setState({ edges: [EDGES[1]] }));
    act(() => dagStoreApi.setState({ edges: EDGES }));
    expect(drawn("e-ab").getAttribute("data-edge-state")).toBe("idle");
  });

  it("right click picks the connection and opens its menu at the pointer; the item removes it", () => {
    renderWithEdges();
    fireEvent.contextMenu(hit("e-ab"), { clientX: 123, clientY: 77 });
    const menu = screen.getByRole("menu", { name: t("canvas.contextMenu.edgeTitle", { from: NAME_A, to: NAME_B }) });
    expect(menu.style.left).toBe("123px");
    expect(menu.style.top).toBe("77px");
    expect(drawn("e-ab").getAttribute("data-edge-state")).toBe("selected");
    const item = screen.getByRole("menuitem", { name: new RegExp(t("canvas.contextMenu.removeEdge")) });
    expect(item).toHaveTextContent(t("canvas.keys.delete"));
    fireEvent.click(item);
    expect(edgeIds()).toEqual(["e-bc"]);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("the connection menu closes on Escape and on a press outside, like the other canvas menus", () => {
    renderWithEdges();
    fireEvent.contextMenu(hit("e-ab"), { clientX: 10, clientY: 10 });
    expect(screen.getByRole("menu")).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.contextMenu(hit("e-ab"), { clientX: 10, clientY: 10 });
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(edgeIds()).toEqual(["e-ab", "e-bc"]);
  });

  it("the step menu lists one «Quitar conexión desde…» per incoming connection and removes the chosen one", async () => {
    renderWithEdges();
    act(() => dagStoreApi.setState({
      edges: [...EDGES, { id: "e-ac", fromNodeId: "aaaaa-1", toNodeId: "ccccc-3", toInputIndex: 1 }],
    }));
    focusStep("ccccc-3");
    fireEvent.keyDown(stepRoot("ccccc-3")!, { key: "F10", shiftKey: true });
    await act(async () => {});
    const fromB = screen.getByRole("menuitem", { name: t("canvas.contextMenu.removeIncomingEdge", { from: NAME_B }) });
    const fromA = screen.getByRole("menuitem", { name: t("canvas.contextMenu.removeIncomingEdge", { from: NAME_A }) });
    expect(fromB).toBeTruthy();
    // The step's own outgoing and the other steps' connections are not offered.
    expect(screen.getAllByRole("menuitem", { name: /Quitar conexión desde/ })).toHaveLength(2);
    act(() => fromA.focus());
    fireEvent.click(fromA);
    await act(async () => {});
    expect(edgeIds()).toEqual(["e-ab", "e-bc"]);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(stepRoot("ccccc-3"));
    expect(screen.getByText(t("canvas.edge.removed", { from: NAME_A, to: NAME_C })).parentElement).toHaveAttribute("role", "status");
  });

  it("a step without incoming connections has no «…desde…» item; its outgoing connection is offered as «…hacia…»", async () => {
    renderWithEdges();
    focusStep("aaaaa-1");
    fireEvent.keyDown(stepRoot("aaaaa-1")!, { key: "F10", shiftKey: true });
    await act(async () => {});
    expect(screen.queryByRole("menuitem", { name: /Quitar conexión desde/ })).toBeNull();
    expect(screen.getByRole("menuitem", { name: t("canvas.contextMenu.removeOutgoingEdge", { to: NAME_B }) })).toBeTruthy();
  });

  it("a step without connections has no «Quitar conexión» item", async () => {
    renderCanvas();
    focusStep("aaaaa-1");
    fireEvent.keyDown(stepRoot("aaaaa-1")!, { key: "F10", shiftKey: true });
    await act(async () => {});
    expect(screen.queryByRole("menuitem", { name: /Quitar conexión/ })).toBeNull();
  });

  it("is not interactive with the hand tool", () => {
    renderWithEdges();
    fireEvent.keyDown(document.body, { key: "h" });
    expect(document.querySelector("[data-edge-hit]")).toBeNull();
    fireEvent.click(drawn("e-ab"));
    expect(drawn("e-ab").getAttribute("data-edge-state")).toBe("idle");
  });

  it("switching to the hand tool drops the picked connection, so Delete cannot remove it unseen", () => {
    renderWithEdges();
    fireEvent.click(hit("e-ab"));
    fireEvent.keyDown(document.body, { key: "h" });
    fireEvent.keyDown(document.body, { key: "v" });
    fireEvent.keyDown(document.body, { key: "Delete" });
    expect(edgeIds()).toEqual(["e-ab", "e-bc"]);
  });

  it("says so when a dropped connection would close a circle, and draws nothing new", async () => {
    renderWithEdges();
    const port = stepRoot("ccccc-3")!.querySelector<HTMLElement>(".port.output");
    expect(port).toBeTruthy();
    fireEvent.mouseDown(port!, { button: 0 });
    // jsdom has no elementFromPoint, which the drop looks the target up with.
    document.elementFromPoint = () => stepRoot("aaaaa-1")!;
    try {
      fireEvent.mouseUp(document.querySelector(".canvas-bg")!);
    } finally {
      delete (document as { elementFromPoint?: unknown }).elementFromPoint;
    }
    await act(async () => {});
    expect(edgeIds()).toEqual(["e-ab", "e-bc"]);
    expect(document.querySelector('p[role="status"]')!.textContent).toMatch(/cerraría un círculo/);
  });

  it("is not interactive while a new connection is being drawn", () => {
    renderWithEdges();
    const port = document.querySelector<HTMLElement>(".port.output");
    expect(port).toBeTruthy();
    fireEvent.mouseDown(port!, { button: 0 });
    expect(document.querySelector("[data-edge-hit]")).toBeNull();
    // jsdom has no elementFromPoint, which the drop looks the target up with.
    document.elementFromPoint = () => null;
    fireEvent.mouseUp(document.querySelector(".canvas-bg")!);
    delete (document as { elementFromPoint?: unknown }).elementFromPoint;
    expect(document.querySelector("[data-edge-hit]")).toBeTruthy();
  });
});

describe("InfiniteCanvas — a presentation opens framed on its page", () => {
  const surface = () => document.querySelector<HTMLElement>("[style*='scale(']")!;

  it("fits the page when there is no frame or linked step, and leaves the edit canvas at 100 %", () => {
    const original = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.classList.contains("canvas-bg") || this.querySelector(":scope > .canvas-bg")) {
        return { x: 0, y: 0, top: 0, left: 0, width: 1000, height: 800, right: 1000, bottom: 800, toJSON: () => ({}) } as DOMRect;
      }
      return original.call(this);
    });
    try {
      const edit = renderCanvas();
      expect(surface().style.transform).toContain("scale(1)");
      edit.unmount();
      renderCanvas({ presentationMode: true });
      expect(surface().style.transform).not.toContain("scale(1)");
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("frames the page again when coming back to it, because the single viewport was left framed on the other page", () => {
    const original = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.classList.contains("canvas-bg") || this.querySelector(":scope > .canvas-bg")) {
        return { x: 0, y: 0, top: 0, left: 0, width: 1000, height: 800, right: 1000, bottom: 800, toJSON: () => ({}) } as DOMRect;
      }
      return original.call(this);
    });
    try {
      const firstPage = canvasStoreApi.getState().currentPageId;
      renderCanvas({
        presentationMode: true,
        nodePositions: { ...Object.fromEntries(IDS.map((id, index) => [id, { x: 100 + index * 400, y: 50 + index * 100 }])), otro: { x: 3000, y: 2000 } },
      });
      const framed = surface().style.transform;
      expect(framed).not.toContain("scale(1)");
      // The other page has content too: framing it replaces the one viewport every page shares.
      act(() => {
        dagStoreApi.setState({ nodes: { ...dagStoreApi.getState().nodes, otro: makeNode("otro", "otra-pagina") } });
        canvasStoreApi.getState().setCurrentPage("otra-pagina");
      });
      const framedOther = surface().style.transform;
      expect(framedOther).not.toBe(framed);
      act(() => canvasStoreApi.getState().setCurrentPage(firstPage));
      expect(surface().style.transform).not.toBe(framedOther);
      expect(surface().style.transform).toBe(framed);
    } finally {
      vi.restoreAllMocks();
    }
  });
});

describe("InfiniteCanvas — mouse resize never goes under the size a step is drawn at", () => {
  it.each(["w", "nw", "sw", "n"])("dragging the %s handle all the way in stops at 300 wide and the base height", (direction) => {
    const onNodeResize = vi.fn();
    renderCanvas({ nodeSizes: { "aaaaa-1": { width: 500, height: 600 } }, onNodeResize });
    const handle = stepRoot("aaaaa-1")!.querySelector<HTMLElement>(`.resize-${direction}`)!;
    fireEvent.mouseDown(handle, { clientX: 100, clientY: 100 });
    fireEvent.mouseMove(handle, { clientX: 100 + 900, clientY: 100 + 900 });
    const [, size] = onNodeResize.mock.calls.at(-1)!;
    expect(size.width).toBeGreaterThanOrEqual(300);
    expect(size.height).toBeGreaterThanOrEqual(getCanvasNodeHeight("table", "", {}));
  });
});

describe("InfiniteCanvas — the frame just created stays selected", () => {
  it("«Crear marco con este paso» leaves the new frame selected, not the step that had focus", async () => {
    const pageId = canvasStoreApi.getState().currentPageId;
    const frame = { id: "f1", pageId, name: "Marco", x: 0, y: 0, width: 400, height: 300, nodeIds: ["aaaaa-1"] };
    renderCanvas({ frames: [frame], onCreateFrameFromSelection: vi.fn(() => "f1") });
    focusStep("aaaaa-1");
    fireEvent.contextMenu(stepRoot("aaaaa-1")!);
    fireEvent.click(screen.getByRole("menuitem", { name: t("canvas.contextMenu.createFrameNode") }));
    // Focus goes back to the step in a microtask once the menu has closed.
    await act(async () => { await Promise.resolve(); });
    expect(document.querySelector(".canvas-frame")!.classList.contains("selected")).toBe(true);
    expect(isSelected("aaaaa-1")).toBe(false);
  });

  it("only ignores the focus given back to the step the menu was opened on, not any other step focused right after", async () => {
    const pageId = canvasStoreApi.getState().currentPageId;
    const frame = { id: "f1", pageId, name: "Marco", x: 0, y: 0, width: 400, height: 300, nodeIds: ["aaaaa-1"] };
    renderCanvas({ frames: [frame], onCreateFrameFromSelection: vi.fn(() => "f1") });
    focusStep("aaaaa-1");
    fireEvent.contextMenu(stepRoot("aaaaa-1")!);
    fireEvent.click(screen.getByRole("menuitem", { name: t("canvas.contextMenu.createFrameNode") }));
    await act(async () => { await Promise.resolve(); });
    focusStep("bbbbb-2");
    expect(isSelected("bbbbb-2")).toBe(true);
  });
});

describe("InfiniteCanvas — Shift+click on a step header", () => {
  it("adds the step to the selection (the press that starts a drag and the click that follows add it once, not twice)", () => {
    renderCanvas();
    const press = (id: string) => {
      const header = stepRoot(id)!.querySelector<HTMLElement>(".node-header")!;
      fireEvent.mouseDown(header, { shiftKey: true });
      fireEvent.mouseUp(header, { shiftKey: true });
      fireEvent.click(header, { shiftKey: true });
    };
    const header = (id: string) => stepRoot(id)!.querySelector<HTMLElement>(".node-header")!;
    fireEvent.mouseDown(header("aaaaa-1"));
    fireEvent.mouseUp(header("aaaaa-1"));
    fireEvent.click(header("aaaaa-1"));
    expect(isSelected("aaaaa-1")).toBe(true);
    press("bbbbb-2");
    expect(isSelected("aaaaa-1")).toBe(true);
    expect(isSelected("bbbbb-2")).toBe(true);
    press("bbbbb-2");
    expect(isSelected("bbbbb-2")).toBe(false);
  });
});

describe("InfiniteCanvas — «Copiar enlace…» says it worked", () => {
  it("shows and announces that the link was copied, and the note goes away", async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderCanvas();
    focusStep("aaaaa-1");
    fireEvent.contextMenu(stepRoot("aaaaa-1")!);
    fireEvent.click(screen.getByRole("menuitem", { name: t("canvas.contextMenu.linkNode") }));
    await act(async () => { await Promise.resolve(); });
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText(t("canvas.share.linkCopied"))).toHaveLength(2);
    // The visible note is hidden from screen readers: the live region already says it.
    const note = screen.getAllByText(t("canvas.share.linkCopied")).find((el) => !el.closest("[role='status']"))!;
    expect(note.getAttribute("aria-hidden")).toBe("true");
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 2600)); });
    expect(screen.getAllByText(t("canvas.share.linkCopied"))).toHaveLength(1);
  });
});
