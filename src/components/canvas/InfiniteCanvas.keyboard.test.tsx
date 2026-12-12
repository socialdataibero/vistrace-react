import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "@/i18n";
import type { DAGEdge, DAGNode } from "@/engine/types";
import { dagStoreApi } from "@/stores/dagStore";
import { canvasStoreApi } from "@/stores/canvasStore";
import { useUIStore } from "@/stores/uiStore";
import InfiniteCanvas from "./InfiniteCanvas";

// Keyboard paths for what used to need the pointer (U12): connecting two existing steps, resizing a
// step, reaching every connection and selecting several steps. The real canvas, driven with keys only.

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

type Spec = { id: string; type?: "table" | "join" | "from" | "chart"; config?: unknown };
type CanvasProps = Partial<React.ComponentProps<typeof InfiniteCanvas>>;
const A = "aaaaa-1";
const B = "bbbbb-2";
const C = "ccccc-3";
/** Name the step shows on the canvas («tabla_aaaaa», «unión_ccccc»…). */
const NAME = (id: string, type: "table" | "join" | "chart" = "table") => `${t(`nodes.defaultNames.${type}`)}_${id.slice(0, 5)}`;

/** The real canvas inside `<main id="lienzo">`, with three «Ver tabla» steps unless told otherwise. */
function renderCanvas(specs: Spec[] = [{ id: A }, { id: B }, { id: C }], edges: DAGEdge[] = [], extraProps: CanvasProps = {}) {
  const pageId = canvasStoreApi.getState().currentPageId;
  dagStoreApi.setState({
    nodes: Object.fromEntries(
      specs.map(({ id, type = "table", config = {} }) => [
        id,
        { id, type, config, inputIds: [], status: "idle", result: null, pageId } as unknown as DAGNode,
      ])
    ),
    edges,
  });
  const onNodeResize = vi.fn();
  const onNodeMove = vi.fn();
  const nodePositions = Object.fromEntries(specs.map(({ id }, index) => [id, { x: 100 + index * 400, y: 50 + index * 100 }]));
  const tree = (props: CanvasProps) => (
    <main id="lienzo" tabIndex={-1}>
      <InfiniteCanvas
        nodePositions={nodePositions}
        nodeSizes={{}}
        frames={[]}
        onNodeMove={onNodeMove}
        onNodeResize={onNodeResize}
        onDeleteNode={vi.fn()}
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
  const rerenderWith = (props: CanvasProps) => utils.rerender(tree({ ...extraProps, ...props }));
  return { ...utils, onNodeResize, onNodeMove, rerenderWith };
}

const stepRoot = (id: string) => document.querySelector<HTMLElement>(`[data-node-id="${id}"]`)!;
/** What Tab does when it reaches a step: keyboard focus on its root. */
const focusStep = (id: string) => act(() => stepRoot(id).focus());
/** Text of the polite live region of the canvas. */
const status = () => document.querySelector('p[role="status"]')!.textContent;
const edgesNow = () =>
  dagStoreApi.getState().edges.map(({ fromNodeId, toNodeId, toInputIndex }) => ({ fromNodeId, toNodeId, toInputIndex }));
const openStepMenu = async (id: string) => {
  focusStep(id);
  fireEvent.keyDown(stepRoot(id), { key: "F10", shiftKey: true });
  await act(async () => {});
};

beforeEach(() => {
  dagStoreApi.setState({ nodes: {}, edges: [] });
  // The ui store is shared by every test: start with the select tool and nothing selected.
  const { result, unmount } = renderHook(() => useUIStore((state) => state));
  act(() => {
    result.current.setActiveTool("select");
    result.current.setSelectedNode(null);
  });
  unmount();
});

afterEach(() => {
  vi.useRealTimers();
  dagStoreApi.setState({ nodes: {}, edges: [] });
});

describe("every connection of a step is reachable from its menu", () => {
  it("lists «Quitar conexión hacia…» per outgoing connection and removes the chosen one", async () => {
    renderCanvas(undefined, [
      { id: "e-ab", fromNodeId: A, toNodeId: B, toInputIndex: 0 },
      { id: "e-ac", fromNodeId: A, toNodeId: C, toInputIndex: 0 },
    ]);
    await openStepMenu(A);
    expect(screen.queryByRole("menuitem", { name: /Quitar conexión desde/ })).toBeNull();
    expect(screen.getAllByRole("menuitem", { name: /Quitar conexión hacia/ })).toHaveLength(2);
    const toC = screen.getByRole("menuitem", { name: t("canvas.contextMenu.removeOutgoingEdge", { to: NAME(C) }) });
    act(() => toC.focus());
    fireEvent.click(toC);
    await act(async () => {});
    expect(edgesNow()).toEqual([{ fromNodeId: A, toNodeId: B, toInputIndex: 0 }]);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(stepRoot(A));
    expect(status()).toBe(t("canvas.edge.removed", { from: NAME(A), to: NAME(C) }));
  });

  it("the step menu moves up when it would leave the window", async () => {
    const original = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function () {
      if (this.getAttribute("role") !== "menu") return original.call(this);
      const top = parseFloat(this.style.top || "0");
      return { top, bottom: top + 600, left: 0, right: 200, width: 200, height: 600, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
    };
    try {
      renderCanvas();
      await openStepMenu(C);
      // The step is at y 250 and jsdom's window is 768 high: a menu 600 high would end at 850, 90 past
      // the 8 px margin, so it goes up to 160.
      expect(window.innerHeight).toBe(768);
      expect(screen.getByRole("menu").style.top).toBe("160px");
    } finally {
      HTMLElement.prototype.getBoundingClientRect = original;
    }
  });
});
