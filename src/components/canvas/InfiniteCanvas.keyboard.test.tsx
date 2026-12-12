import { act, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t, tp } from "@/i18n";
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
const isSelected = (id: string) => stepRoot(id).classList.contains("selected");
/** What Tab does when it reaches a step: keyboard focus on its root. */
const focusStep = (id: string) => act(() => stepRoot(id).focus());
/** Text of the polite live region of the canvas. */
const status = () => document.querySelector('p[role="status"]')!.textContent;
/** The node holding the current announcement: a new announcement is a new node, even with the same text. */
const announcementNode = () => document.querySelector('p[role="status"] span');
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

describe("connect two existing steps from the step menu", () => {
  const connectItem = () => screen.getByRole("menuitem", { name: t("canvas.contextMenu.connectTo") });

  it("Shift+F10 → «Conectar con…» → target: connects, says so and returns focus to the source step", async () => {
    const user = userEvent.setup();
    renderCanvas();
    await openStepMenu(A);
    act(() => connectItem().focus());
    await user.keyboard("{Enter}");
    await act(async () => {});
    expect(screen.getByRole("menu", { name: t("canvas.connect.title", { from: NAME(A) }) })).toBeTruthy();
    const targets = screen.getAllByRole("menuitem");
    expect(targets.map((item) => item.textContent)).toEqual([NAME(B), NAME(C)]);
    expect(targets[0]).toHaveFocus();
    await user.keyboard("{ArrowDown}{Enter}");
    await act(async () => {});
    expect(edgesNow()).toEqual([{ fromNodeId: A, toNodeId: C, toInputIndex: 0 }]);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(stepRoot(A));
    expect(isSelected(A)).toBe(true);
    expect(status()).toBe(t("canvas.connect.done", { from: NAME(A), to: NAME(C) }));
  });

  it("a held Enter on «Conectar con…» opens the list and does not choose its first target", async () => {
    const user = userEvent.setup();
    renderCanvas(undefined, [{ id: "e-cb", fromNodeId: C, toNodeId: B, toInputIndex: 0 }]);
    await openStepMenu(A);
    act(() => connectItem().focus());
    // The key stays down long enough for the system to repeat it, then comes up.
    await user.keyboard("{Enter>3/}");
    await act(async () => {});
    expect(edgesNow()).toEqual([{ fromNodeId: C, toNodeId: B, toInputIndex: 0 }]);
    expect(screen.getByRole("menu", { name: t("canvas.connect.title", { from: NAME(A) }) })).toBeTruthy();
    // A repeated key press that says so (event.repeat) is ignored as well.
    const first = screen.getAllByRole("menuitem")[0];
    const repeated = new KeyboardEvent("keydown", { key: "Enter", repeat: true, bubbles: true, cancelable: true });
    act(() => {
      first.dispatchEvent(repeated);
    });
    expect(repeated.defaultPrevented).toBe(true);
    // Once the key is up, the next press chooses the focused target.
    await user.keyboard("{Enter}");
    await act(async () => {});
    expect(edgesNow()).toEqual([{ fromNodeId: A, toNodeId: B, toInputIndex: 0 }]);
  });

  it("the first Enter of the next step menu counts, after Enter chose a target and closed the last one", async () => {
    const user = userEvent.setup();
    renderCanvas();
    await openStepMenu(A);
    act(() => connectItem().focus());
    await user.keyboard("{Enter}");
    await act(async () => {});
    // Choose the first target and close the menu with the key still down: its key-up reaches no menu.
    await user.keyboard("{Enter>}");
    await act(async () => {});
    expect(screen.queryByRole("menu")).toBeNull();
    await user.keyboard("{/Enter}");
    await openStepMenu(B);
    act(() => connectItem().focus());
    await user.keyboard("{Enter}");
    await act(async () => {});
    expect(screen.getByRole("menu", { name: t("canvas.connect.title", { from: NAME(B) }) })).toBeTruthy();
  });

  it("says so when the connection cannot be made", async () => {
    const originalAddEdge = dagStoreApi.getState().addEdge;
    dagStoreApi.setState({ addEdge: () => null } as never);
    try {
      renderCanvas();
      await openStepMenu(A);
      fireEvent.click(connectItem());
      await act(async () => {});
      fireEvent.click(screen.getByRole("menuitem", { name: NAME(B) }));
      await act(async () => {});
      expect(screen.queryByRole("menu")).toBeNull();
      expect(status()).toBe(t("canvas.connect.failed", { from: NAME(A), to: NAME(B) }));
    } finally {
      dagStoreApi.setState({ addEdge: originalAddEdge });
    }
  });

  it("Escape in the list closes it without connecting and returns focus to the step", async () => {
    const user = userEvent.setup();
    renderCanvas();
    await openStepMenu(A);
    fireEvent.click(connectItem());
    await act(async () => {});
    expect(screen.getAllByRole("menuitem")[0]).toHaveFocus();
    await user.keyboard("{Escape}");
    await act(async () => {});
    expect(screen.queryByRole("menu")).toBeNull();
    expect(edgesNow()).toEqual([]);
    expect(document.activeElement).toBe(stepRoot(A));
  });

  it("never offers a «Fuente de datos», a step that would close a cycle, or the input it already feeds; a taken input says what it replaces", async () => {
    renderCanvas(
      [{ id: A, type: "from", config: { tableName: "ventas" } }, { id: B }, { id: C }],
      [
        { id: "e-ab", fromNodeId: A, toNodeId: B, toInputIndex: 0 },
        { id: "e-bc", fromNodeId: B, toNodeId: C, toInputIndex: 0 },
      ]
    );
    // From C: A is a source and B is upstream of C, so there is nowhere to connect and no item.
    await openStepMenu(C);
    expect(screen.queryByRole("menuitem", { name: t("canvas.contextMenu.connectTo") })).toBeNull();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    await act(async () => {});
    // From A: it already feeds B, and C's only input is taken by B.
    await openStepMenu(A);
    fireEvent.click(connectItem());
    await act(async () => {});
    const targets = screen.getAllByRole("menuitem");
    expect(targets.map((item) => item.textContent)).toEqual([t("canvas.connect.targetReplaces", { to: NAME(C), old: NAME(B) })]);
    fireEvent.click(targets[0]);
    await act(async () => {});
    expect(edgesNow()).toEqual([
      { fromNodeId: A, toNodeId: B, toInputIndex: 0 },
      { fromNodeId: A, toNodeId: C, toInputIndex: 0 },
    ]);
  });

  it("a step with two inputs is offered once per input, and the chosen input is the one connected and announced", async () => {
    renderCanvas([{ id: A }, { id: B }, { id: C, type: "join" }], [{ id: "e-bc", fromNodeId: B, toNodeId: C, toInputIndex: 0 }]);
    await openStepMenu(A);
    fireEvent.click(connectItem());
    await act(async () => {});
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      NAME(B),
      t("canvas.connect.targetLeftReplaces", { to: NAME(C, "join"), old: NAME(B) }),
      t("canvas.connect.targetRight", { to: NAME(C, "join") }),
    ]);
    fireEvent.click(screen.getByRole("menuitem", { name: t("canvas.connect.targetRight", { to: NAME(C, "join") }) }));
    await act(async () => {});
    expect(edgesNow()).toHaveLength(2);
    expect(edgesNow()).toContainEqual({ fromNodeId: A, toNodeId: C, toInputIndex: 1 });
    expect(status()).toBe(t("canvas.connect.doneInput", { from: NAME(A), to: NAME(C, "join"), n: 2 }));
  });

  it("the menu of a selection of several steps has no «Conectar con…»", async () => {
    renderCanvas();
    fireEvent.click(stepRoot(A));
    fireEvent.click(stepRoot(B), { shiftKey: true });
    fireEvent.keyDown(stepRoot(B), { key: "F10", shiftKey: true });
    await act(async () => {});
    expect(screen.getByRole("menu", { name: t("canvas.contextMenu.selectionTitle") })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: t("canvas.contextMenu.connectTo") })).toBeNull();
  });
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

  it("lists the outgoing connections in the order Tab visits the steps, whatever order they were made in", async () => {
    renderCanvas(undefined, [
      { id: "e-ac", fromNodeId: A, toNodeId: C, toInputIndex: 0 },
      { id: "e-ab", fromNodeId: A, toNodeId: B, toInputIndex: 0 },
    ]);
    await openStepMenu(A);
    expect(screen.getAllByRole("menuitem", { name: /Quitar conexión hacia/ }).map((item) => item.textContent)).toEqual([
      t("canvas.contextMenu.removeOutgoingEdge", { to: NAME(B) }),
      t("canvas.contextMenu.removeOutgoingEdge", { to: NAME(C) }),
    ]);
  });

  it("two connections from one step to both inputs of a join are listed by input", async () => {
    renderCanvas(
      [{ id: A }, { id: B, type: "join" }],
      [
        { id: "e-ab-2", fromNodeId: A, toNodeId: B, toInputIndex: 1 },
        { id: "e-ab-1", fromNodeId: A, toNodeId: B, toInputIndex: 0 },
      ]
    );
    await openStepMenu(A);
    expect(screen.getAllByRole("menuitem", { name: /Quitar conexión hacia/ }).map((item) => item.textContent)).toEqual([
      t("canvas.contextMenu.removeOutgoingEdgeInput", { to: NAME(B, "join"), n: 1 }),
      t("canvas.contextMenu.removeOutgoingEdgeInput", { to: NAME(B, "join"), n: 2 }),
    ]);
  });

  it("with the hand tool, pressing on the step menu outside its items (title, scroll bar) keeps it open", async () => {
    renderCanvas();
    const { result, unmount } = renderHook(() => useUIStore((state) => state));
    act(() => result.current.setActiveTool("hand"));
    unmount();
    await openStepMenu(A);
    const menu = screen.getByRole("menu");
    fireEvent.mouseDown(menu, { button: 0 });
    await act(async () => {});
    expect(screen.getByRole("menu")).toBe(menu);
    expect(document.querySelector<HTMLElement>(".canvas-bg")!.style.cursor).not.toBe("grabbing");
  });

  it("the step menu moves left when it would leave the window on the right", async () => {
    const original = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function () {
      if (this.getAttribute("role") !== "menu") return original.call(this);
      const left = parseFloat(this.style.left || "0");
      return { top: 0, bottom: 100, left, right: left + 600, width: 600, height: 100, x: left, y: 0, toJSON: () => ({}) } as DOMRect;
    };
    try {
      renderCanvas();
      await openStepMenu(C);
      // The menu opens at x 540 (the canvas counts as 800 wide in jsdom). jsdom's window is 1024 wide: a menu
      // 600 wide must end 8 px before it, at 1016, so it starts at 416.
      expect(window.innerWidth).toBe(1024);
      expect(screen.getByRole("menu").style.left).toBe("416px");
    } finally {
      HTMLElement.prototype.getBoundingClientRect = original;
    }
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

describe("resize the focused step with Alt+Shift+arrows", () => {
  const press = (id: string, key: string) => fireEvent.keyDown(stepRoot(id), { key, altKey: true, shiftKey: true });

  it("→ changes the width and ↓ the height in steps of 20; the step does not move", () => {
    vi.useFakeTimers();
    const { onNodeResize, onNodeMove } = renderCanvas();
    focusStep(A);
    // jsdom measures nothing, so a «Ver tabla» step counts with its default 320 × 315.
    press(A, "ArrowRight");
    expect(onNodeResize).toHaveBeenLastCalledWith(A, { width: 340, height: 315 });
    press(A, "ArrowDown");
    expect(onNodeResize).toHaveBeenLastCalledWith(A, { width: 320, height: 335 });
    expect(onNodeMove).not.toHaveBeenCalled();
    // One polite announcement, after the keys stop.
    expect(status()).toBe("");
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(status()).toBe(t("canvas.resize.changed", { name: NAME(A), width: 320, height: 335 }));
  });

  it("a burst of presses is announced once, 400 ms after the last one", () => {
    vi.useFakeTimers();
    renderCanvas();
    focusStep(A);
    press(A, "ArrowRight");
    act(() => {
      vi.advanceTimersByTime(300);
    });
    press(A, "ArrowRight");
    act(() => {
      vi.advanceTimersByTime(300);
    });
    press(A, "ArrowDown");
    act(() => {
      vi.advanceTimersByTime(399);
    });
    // 999 ms after the first press, 399 after the last: nothing said yet.
    expect(status()).toBe("");
    act(() => {
      vi.advanceTimersByTime(1);
    });
    // The size is not fed back here, so the last press says 320 × 335.
    expect(status()).toBe(t("canvas.resize.changed", { name: NAME(A), width: 320, height: 335 }));
  });

  it("a collapsed step has no height to change: ↑↓ do nothing, ←→ still work", () => {
    const { onNodeResize } = renderCanvas(undefined, [], { nodeSizes: { [A]: { width: 500, height: 400 } } });
    fireEvent.click(within(stepRoot(A)).getByRole("button", { name: /^Contraer/ }));
    focusStep(A);
    press(A, "ArrowDown");
    press(A, "ArrowUp");
    expect(onNodeResize).not.toHaveBeenCalled();
    press(A, "ArrowRight");
    expect(onNodeResize).toHaveBeenLastCalledWith(A, { width: 520, height: 400 });
  });

  it("starts from the size the step already has", () => {
    const { onNodeResize } = renderCanvas(undefined, [], { nodeSizes: { [A]: { width: 500, height: 400 } } });
    focusStep(A);
    press(A, "ArrowLeft");
    expect(onNodeResize).toHaveBeenLastCalledWith(A, { width: 480, height: 400 });
    press(A, "ArrowUp");
    expect(onNodeResize).toHaveBeenLastCalledWith(A, { width: 500, height: 380 });
  });

  it("stops at the minimum of the step type and says so", () => {
    vi.useFakeTimers();
    const { onNodeResize, rerenderWith } = renderCanvas([{ id: A }, { id: B, type: "chart" }]);
    focusStep(A);
    press(A, "ArrowUp");
    expect(onNodeResize).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(status()).toBe(t("canvas.resize.minHeight", { name: NAME(A), height: 315 }));
    // A table cannot be narrower than 300 (no step is drawn narrower); a chart, than 640 (but it can still lose height down to 420).
    rerenderWith({ nodeSizes: { [A]: { width: 260, height: 400 }, [B]: { width: 640, height: 500 } } });
    press(A, "ArrowLeft");
    focusStep(B);
    press(B, "ArrowLeft");
    expect(onNodeResize).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(status()).toBe(t("canvas.resize.minWidth", { name: NAME(B, "chart"), width: 640 }));
    press(B, "ArrowUp");
    expect(onNodeResize).toHaveBeenLastCalledWith(B, { width: 640, height: 480 });
  });

  it("never announces a width the step cannot show (every step is drawn at least 300 wide)", () => {
    vi.useFakeTimers();
    const { onNodeResize, rerenderWith } = renderCanvas(undefined, [], { nodeSizes: { [A]: { width: 320, height: 400 } } });
    focusStep(A);
    press(A, "ArrowLeft");
    expect(onNodeResize).toHaveBeenLastCalledWith(A, { width: 300, height: 400 });
    onNodeResize.mockClear();
    rerenderWith({ nodeSizes: { [A]: { width: 300, height: 400 } } });
    press(A, "ArrowLeft");
    expect(onNodeResize).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(status()).toBe(t("canvas.resize.minWidth", { name: NAME(A), width: 300 }));
  });

  it("a width stored under 300 (left by the mouse) counts as the 300 the step shows", () => {
    vi.useFakeTimers();
    const { onNodeResize } = renderCanvas(undefined, [], { nodeSizes: { [A]: { width: 260, height: 400 } } });
    focusStep(A);
    press(A, "ArrowLeft");
    expect(onNodeResize).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(status()).toBe(t("canvas.resize.minWidth", { name: NAME(A), width: 300 }));
    press(A, "ArrowRight");
    expect(onNodeResize).toHaveBeenLastCalledWith(A, { width: 320, height: 400 });
  });

  it("a step narrower than the minimum of its type says the width it has, not the minimum", () => {
    vi.useFakeTimers();
    const { onNodeResize } = renderCanvas([{ id: A, type: "chart" }], [], { nodeSizes: { [A]: { width: 500, height: 500 } } });
    focusStep(A);
    press(A, "ArrowLeft");
    expect(onNodeResize).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(status()).toBe(t("canvas.resize.minWidth", { name: NAME(A, "chart"), width: 500 }));
  });

  it("a step shorter than the minimum height says the height it has", () => {
    vi.useFakeTimers();
    const { onNodeResize } = renderCanvas();
    Object.defineProperty(stepRoot(A), "offsetHeight", { configurable: true, value: 120 });
    focusStep(A);
    press(A, "ArrowUp");
    expect(onNodeResize).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(status()).toBe(t("canvas.resize.minHeight", { name: NAME(A), height: 120 }));
  });

  it("keeps the browser from scrolling or selecting text, and ignores the arrows with Ctrl or ⌘ held too", () => {
    const { onNodeResize } = renderCanvas();
    focusStep(A);
    const event = new KeyboardEvent("keydown", { key: "ArrowRight", altKey: true, shiftKey: true, bubbles: true, cancelable: true });
    act(() => {
      stepRoot(A).dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    expect(onNodeResize).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(stepRoot(A), { key: "ArrowRight", altKey: true, shiftKey: true, ctrlKey: true });
    fireEvent.keyDown(stepRoot(A), { key: "ArrowRight", altKey: true, shiftKey: true, metaKey: true });
    expect(onNodeResize).toHaveBeenCalledTimes(1);
  });

  it("does nothing in presentation mode", () => {
    const { onNodeResize, rerenderWith } = renderCanvas(undefined, [], { presentationMode: true });
    // With the only selected step, the keys resize it from the canvas (checked below, out of presentation).
    const { result, unmount } = renderHook(() => useUIStore((state) => state));
    act(() => result.current.setSelectedNode(A));
    unmount();
    const lienzo = document.getElementById("lienzo")!;
    fireEvent.keyDown(lienzo, { key: "ArrowRight", altKey: true, shiftKey: true });
    expect(onNodeResize).not.toHaveBeenCalled();
    rerenderWith({ presentationMode: false });
    fireEvent.keyDown(lienzo, { key: "ArrowRight", altKey: true, shiftKey: true });
    expect(onNodeResize).toHaveBeenCalledTimes(1);
  });
});

describe("select several steps from the keyboard", () => {
  const toggle = (id: string) => fireEvent.keyDown(stepRoot(id), { key: " ", code: "Space", shiftKey: true });
  const selected = () => [A, B, C].map(isSelected);

  it("Shift+Space marks steps one by one, and moving focus no longer replaces the selection", () => {
    renderCanvas();
    focusStep(A);
    expect(selected()).toEqual([true, false, false]);
    toggle(A);
    expect(selected()).toEqual([true, false, false]);
    expect(status()).toBe(t("canvas.selection.pinned", { name: NAME(A) }));
    focusStep(B);
    expect(selected()).toEqual([true, false, false]);
    toggle(B);
    expect(selected()).toEqual([true, true, false]);
    expect(status()).toBe(tp("canvas.selection.added", 2, { name: NAME(B) }));
    focusStep(C);
    expect(selected()).toEqual([true, true, false]);
    focusStep(B);
    toggle(B);
    expect(selected()).toEqual([true, false, false]);
    expect(status()).toBe(tp("canvas.selection.removed", 1, { name: NAME(B) }));
    focusStep(A);
    toggle(A);
    expect(selected()).toEqual([false, false, false]);
    expect(status()).toBe(t("canvas.selection.removedNone", { name: NAME(A) }));
  });

  it("without Shift+Space, focus still selects only the focused step", () => {
    renderCanvas();
    focusStep(A);
    focusStep(B);
    expect(selected()).toEqual([false, true, false]);
  });

  it("the selection built this way acts as one: the arrows move all of it and its menu is the selection's", async () => {
    const { onNodeMove } = renderCanvas();
    focusStep(A);
    toggle(A);
    focusStep(C);
    toggle(C);
    fireEvent.keyDown(stepRoot(C), { key: "ArrowRight" });
    expect(onNodeMove.mock.calls.map((call) => call[0]).sort()).toEqual([A, C]);
    fireEvent.keyDown(stepRoot(C), { key: "F10", shiftKey: true });
    await act(async () => {});
    expect(screen.getByRole("menu", { name: t("canvas.contextMenu.selectionTitle") })).toBeTruthy();
  });

  it("a click or Escape ends it: the next focused step is selected alone again", () => {
    renderCanvas();
    focusStep(A);
    toggle(A);
    focusStep(B);
    toggle(B);
    fireEvent.click(stepRoot(C));
    expect(selected()).toEqual([false, false, true]);
    focusStep(A);
    expect(selected()).toEqual([true, false, false]);
    toggle(A);
    focusStep(B);
    toggle(B);
    fireEvent.keyDown(stepRoot(B), { key: "Escape" });
    expect(selected()).toEqual([false, false, false]);
    focusStep(C);
    expect(selected()).toEqual([false, false, true]);
  });

  it("a selection changed any other way is forgotten, even if it later comes back the same", () => {
    renderCanvas();
    focusStep(A);
    toggle(A);
    // Another way of changing the selection (here, the store), then the same selection again.
    const { result, unmount } = renderHook(() => useUIStore((state) => state));
    act(() => result.current.setSelectedNode(null));
    act(() => result.current.setSelectedNode(A));
    unmount();
    focusStep(B);
    expect(selected()).toEqual([false, true, false]);
  });

  it("a kept selection replaced by another of the same size is forgotten", () => {
    renderCanvas();
    focusStep(A);
    toggle(A);
    // A right click selects B alone without going through the keyboard selection.
    fireEvent.contextMenu(stepRoot(B));
    expect(selected()).toEqual([false, true, false]);
    fireEvent.keyDown(document.querySelector("[role='menu']")!, { key: "Escape" });
    focusStep(C);
    expect(selected()).toEqual([false, false, true]);
  });

  it("a click on a step of the kept selection also ends it", () => {
    renderCanvas();
    focusStep(A);
    toggle(A);
    fireEvent.click(stepRoot(A));
    expect(selected()).toEqual([true, false, false]);
    focusStep(B);
    expect(selected()).toEqual([false, true, false]);
  });

  it("Shift+Space on a step does not start the temporary hand, a held key toggles once, and plain Space still pans", () => {
    renderCanvas();
    const background = document.querySelector<HTMLElement>(".canvas-bg")!;
    focusStep(A);
    toggle(A);
    focusStep(B);
    toggle(B);
    fireEvent.keyDown(stepRoot(B), { key: " ", code: "Space", shiftKey: true, repeat: true });
    expect(selected()).toEqual([true, true, false]);
    expect(background.style.cursor).toBe("default");
    fireEvent.keyDown(stepRoot(B), { key: " ", code: "Space" });
    expect(background.style.cursor).toBe("grab");
    fireEvent.keyUp(stepRoot(B), { key: " ", code: "Space" });
  });

  it("Ctrl/⌘+A selects every step of the page; Shift+Space then takes one out and it stays out", () => {
    renderCanvas();
    focusStep(B);
    fireEvent.keyDown(stepRoot(B), { key: "a", ctrlKey: true });
    expect(selected()).toEqual([true, true, true]);
    expect(status()).toBe(tp("canvas.selection.all", 3));
    toggle(B);
    expect(selected()).toEqual([true, false, true]);
    focusStep(A);
    focusStep(B);
    expect(selected()).toEqual([true, false, true]);
  });

  it("Ctrl/⌘+A on the canvas keeps the browser from selecting the text of the page", () => {
    renderCanvas();
    focusStep(B);
    const event = new KeyboardEvent("keydown", { key: "a", ctrlKey: true, bubbles: true, cancelable: true });
    act(() => {
      stepRoot(B).dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    expect(selected()).toEqual([true, true, true]);
  });

  it("Ctrl/⌘+A in a text field is left to the field", () => {
    renderCanvas();
    const field = document.createElement("input");
    document.body.appendChild(field);
    const event = new KeyboardEvent("keydown", { key: "a", ctrlKey: true, bubbles: true, cancelable: true });
    field.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(selected()).toEqual([false, false, false]);
  });

  it("the selection survives a menu action on another step that only has focus", async () => {
    renderCanvas();
    focusStep(A);
    toggle(A);
    focusStep(C);
    toggle(C);
    focusStep(B);
    fireEvent.keyDown(stepRoot(B), { key: "F10", shiftKey: true });
    await act(async () => {});
    expect(screen.getByRole("menu", { name: t("canvas.contextMenu.nodeTitle") })).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: t("canvas.contextMenu.connectTo") }));
    await act(async () => {});
    fireEvent.click(screen.getByRole("menuitem", { name: NAME(C) }));
    await act(async () => {});
    expect(edgesNow()).toEqual([{ fromNodeId: B, toNodeId: C, toInputIndex: 0 }]);
    expect(document.activeElement).toBe(stepRoot(B));
    expect(selected()).toEqual([true, false, true]);
  });

  it("Delete acts on the selection built with the keyboard, not on the step just taken out of it", () => {
    const onDeleteNode = vi.fn();
    renderCanvas(undefined, [], { onDeleteNode });
    focusStep(A);
    toggle(A);
    focusStep(C);
    toggle(C);
    toggle(C);
    expect(selected()).toEqual([true, false, false]);
    fireEvent.keyDown(stepRoot(C), { key: "Delete" });
    expect(onDeleteNode.mock.calls.map((call) => call[0])).toEqual([A]);
  });

  it("with focus on a step outside it, the arrows and Delete act on the selection", () => {
    const onDeleteNode = vi.fn();
    const { onNodeMove } = renderCanvas(undefined, [], { onDeleteNode });
    focusStep(A);
    toggle(A);
    focusStep(C);
    toggle(C);
    focusStep(B);
    fireEvent.keyDown(stepRoot(B), { key: "ArrowDown" });
    expect(onNodeMove.mock.calls.map((call) => call[0]).sort()).toEqual([A, C]);
    fireEvent.keyDown(stepRoot(B), { key: "Delete" });
    expect(onDeleteNode.mock.calls.map((call) => call[0]).sort()).toEqual([A, C]);
  });

  it("Delete with focus on a step outside the selection says how many steps went (focus does not move)", () => {
    renderCanvas();
    focusStep(A);
    toggle(A);
    focusStep(C);
    toggle(C);
    focusStep(B);
    fireEvent.keyDown(stepRoot(B), { key: "Delete" });
    expect(status()).toBe(tp("canvas.selection.deleted", 2));
    expect(status()).toBe("Se eliminaron 2 pasos seleccionados.");
    expect(document.activeElement).toBe(stepRoot(B));
  });

  it("the same with a single step marked, in the singular; deleting the focused step itself says nothing new", () => {
    renderCanvas();
    focusStep(A);
    toggle(A);
    focusStep(B);
    fireEvent.keyDown(stepRoot(B), { key: "Delete" });
    expect(status()).toBe("Se eliminó 1 paso seleccionado.");
    fireEvent.keyDown(stepRoot(B), { key: "Escape" });
    focusStep(C);
    // Each announcement is a new node (keyed by its token): the same text again would still be a new one.
    const before = announcementNode();
    fireEvent.keyDown(stepRoot(C), { key: "Delete" });
    expect(announcementNode()).toBe(before);
  });

  it("Delete with focus on the canvas says how many steps went, e.g. after Ctrl/⌘+A", () => {
    renderCanvas();
    const canvas = document.getElementById("lienzo")!;
    act(() => canvas.focus());
    fireEvent.keyDown(canvas, { key: "a", ctrlKey: true });
    expect(status()).toBe(tp("canvas.selection.all", 3));
    fireEvent.keyDown(canvas, { key: "Delete" });
    expect(status()).toBe(tp("canvas.selection.deleted", 3));
    expect(document.activeElement).toBe(canvas);
  });

  it("with focus on a step outside it, Ctrl/⌘+D duplicates the selection", () => {
    renderCanvas();
    focusStep(A);
    toggle(A);
    focusStep(C);
    toggle(C);
    focusStep(B);
    fireEvent.keyDown(stepRoot(B), { key: "d", ctrlKey: true });
    expect(Object.keys(dagStoreApi.getState().nodes)).toHaveLength(5);
  });

  it("deleting a step that only has focus, from its menu, keeps the selection built with the keyboard", async () => {
    const onDeleteNode = vi.fn();
    renderCanvas(undefined, [], { onDeleteNode });
    focusStep(A);
    toggle(A);
    focusStep(C);
    toggle(C);
    focusStep(B);
    fireEvent.keyDown(stepRoot(B), { key: "F10", shiftKey: true });
    await act(async () => {});
    fireEvent.click(screen.getByRole("menuitem", { name: t("canvas.contextMenu.deleteNode") }));
    await act(async () => {});
    expect(onDeleteNode.mock.calls.map((call) => call[0])).toEqual([B]);
    expect([A, C].map(isSelected)).toEqual([true, true]);
    // Focus leaves the deleted step for the next one, without taking the selection.
    expect(document.activeElement).toBe(stepRoot(C));
    expect(selected()).toEqual([true, false, true]);
  });

  /** Click on A, Shift+click on B and C, then Shift+click on C again: A and B stay selected, focus stays on C. */
  const shiftClickOutOfSelection = () => {
    fireEvent.click(stepRoot(A));
    fireEvent.click(stepRoot(B), { shiftKey: true });
    fireEvent.click(stepRoot(C), { shiftKey: true });
    // A pointer press focuses the step without selecting it (that is the click's job).
    fireEvent.mouseDown(stepRoot(C));
    act(() => stepRoot(C).focus());
    fireEvent.click(stepRoot(C), { shiftKey: true });
    expect(selected()).toEqual([true, true, false]);
    expect(document.activeElement).toBe(stepRoot(C));
  };

  it("Ctrl/⌘+D duplicates the selection, not the step just taken out of it with Shift+click", () => {
    renderCanvas();
    shiftClickOutOfSelection();
    fireEvent.keyDown(stepRoot(C), { key: "d", ctrlKey: true });
    expect(Object.keys(dagStoreApi.getState().nodes)).toHaveLength(5);
  });

  it("Ctrl/⌘+C copies the selection, not the step just taken out of it with Shift+click", async () => {
    renderCanvas();
    shiftClickOutOfSelection();
    fireEvent.keyDown(stepRoot(C), { key: "c", ctrlKey: true });
    await act(async () => {});
    fireEvent.keyDown(stepRoot(C), { key: "v", ctrlKey: true });
    await act(async () => {});
    expect(Object.keys(dagStoreApi.getState().nodes)).toHaveLength(5);
  });

  it("with nothing selected, Ctrl/⌘+D duplicates the focused step", () => {
    renderCanvas();
    focusStep(B);
    const { result, unmount } = renderHook(() => useUIStore((state) => state));
    act(() => result.current.setSelectedNode(null));
    unmount();
    expect(selected()).toEqual([false, false, false]);
    fireEvent.keyDown(stepRoot(B), { key: "d", ctrlKey: true });
    expect(Object.keys(dagStoreApi.getState().nodes)).toHaveLength(4);
  });

  it("resizing acts on the focused step only, also inside a selection of several", () => {
    const { onNodeResize } = renderCanvas();
    focusStep(A);
    toggle(A);
    focusStep(B);
    toggle(B);
    fireEvent.keyDown(stepRoot(B), { key: "ArrowRight", altKey: true, shiftKey: true });
    expect(onNodeResize).toHaveBeenCalledTimes(1);
    expect(onNodeResize).toHaveBeenLastCalledWith(B, { width: 340, height: 315 });
  });
});
