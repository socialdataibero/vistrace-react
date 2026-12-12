import { fireEvent, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeHelp, useHelpStore } from "@/lib/helpState";
import { isCanvasFocus, isControlTarget, isTypingTarget, useCanvasShortcuts } from "./useCanvasShortcuts";

type Params = Parameters<typeof useCanvasShortcuts>[0];

let canvas: HTMLDivElement;

beforeEach(() => {
  canvas = document.createElement("div");
  document.body.appendChild(canvas);
});

afterEach(() => {
  closeHelp();
  document.body.innerHTML = "";
});

function setup(overrides: Partial<Params> = {}) {
  const params: Params = {
    canvasRef: { current: canvas },
    presentationMode: false,
    selectedFrameId: null,
    getSelectionScope: vi.fn(() => []),
    getVisibleCenter: vi.fn(() => ({ x: 600, y: 400 })),
    screenToCanvas: vi.fn((x: number, y: number) => ({ x, y })),
    handleCopySelection: vi.fn(async () => {}),
    handleDuplicateSelection: vi.fn(),
    handlePasteSelection: vi.fn(),
    handleDeleteNodes: vi.fn(),
    onDeleteFrame: vi.fn(),
    setSelectedFrameId: vi.fn(),
    onAddNode: vi.fn(() => "new"),
    closeMenus: vi.fn(),
    clearSelection: vi.fn(),
    setActiveTool: vi.fn(),
    isEditingTarget: (target) =>
      Boolean(target?.closest?.("input, textarea, select, button, .cm-editor, [contenteditable='true']")),
    setSpacePressed: vi.fn(),
    undoCanvas: vi.fn(),
    redoCanvas: vi.fn(),
    toggleFocusMode: vi.fn(),
    nodeShortcuts: { f: "from" },
    menuOpen: false,
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    zoomReset: vi.fn(),
    fitToScreen: vi.fn(),
    openAddStepMenu: vi.fn(),
    openNodeContextMenu: vi.fn(),
    moveSelection: vi.fn(),
    panBy: vi.fn(),
    ...overrides,
  };
  const hook = renderHook((props: Params) => useCanvasShortcuts(props), { initialProps: params });
  return { params, ...hook };
}

const press = (init: KeyboardEventInit, target: Element = document.body) => fireEvent.keyDown(target, init);

describe("useCanvasShortcuts — new keys", () => {
  it("zooms with + / = / - and fits with Shift+1, resets with Shift+0", () => {
    const { params } = setup();
    press({ key: "+" });
    press({ key: "=" });
    press({ key: "-" });
    press({ key: "!", code: "Digit1", shiftKey: true });
    press({ key: "=", code: "Digit0", shiftKey: true });
    expect(params.zoomIn).toHaveBeenCalledTimes(2);
    expect(params.zoomOut).toHaveBeenCalledTimes(1);
    expect(params.fitToScreen).toHaveBeenCalledTimes(1);
    expect(params.zoomReset).toHaveBeenCalledTimes(1);
  });

  it("zooms even in presentation mode", () => {
    const { params } = setup({ presentationMode: true });
    press({ key: "+" });
    expect(params.zoomIn).toHaveBeenCalled();
  });

  it("opens the help on the shortcuts tab with ?", () => {
    setup();
    press({ key: "?", shiftKey: true });
    const { result } = renderHook(() => useHelpStore((state) => state));
    expect(result.current).toMatchObject({ open: true, tab: "atajos" });
  });

  it("opens the add-step menu with A, Shift+F10 and the menu key when nothing is selected", () => {
    const { params } = setup();
    press({ key: "a" });
    press({ key: "F10", shiftKey: true });
    press({ key: "ContextMenu" });
    expect(params.openAddStepMenu).toHaveBeenCalledTimes(3);
    expect(params.openNodeContextMenu).not.toHaveBeenCalled();
  });

  it("opens the selected step's menu with Shift+F10 / menu key", () => {
    const { params } = setup({ getSelectionScope: vi.fn(() => ["n1", "n2"]) });
    press({ key: "F10", shiftKey: true });
    press({ key: "ContextMenu" });
    expect(params.openNodeContextMenu).toHaveBeenCalledTimes(2);
    expect(params.openNodeContextMenu).toHaveBeenCalledWith("n1");
    expect(params.openAddStepMenu).not.toHaveBeenCalled();
  });

  it("moves the selected step with the arrow keys (Shift = 50px)", () => {
    const { params } = setup({ getSelectionScope: vi.fn(() => ["n1"]) });
    press({ key: "ArrowRight" });
    press({ key: "ArrowUp", shiftKey: true });
    expect(params.moveSelection).toHaveBeenNthCalledWith(1, 10, 0, ["n1"]);
    expect(params.moveSelection).toHaveBeenNthCalledWith(2, 0, -50, ["n1"]);
  });

  it("does not move anything without a selection, or from a control inside a step", () => {
    const { params, rerender } = setup();
    press({ key: "ArrowRight" });
    expect(params.moveSelection).not.toHaveBeenCalled();

    const step = document.createElement("div");
    step.setAttribute("data-node-id", "n1");
    const button = document.createElement("button");
    step.appendChild(button);
    canvas.appendChild(step);
    rerender({ ...params, getSelectionScope: vi.fn(() => ["n1"]) });
    press({ key: "ArrowRight" }, button);
    expect(params.moveSelection).not.toHaveBeenCalled();
    press({ key: "ArrowRight" }, step);
    expect(params.moveSelection).toHaveBeenCalledWith(10, 0, ["n1"]);
  });

  it("ignores every new key while typing", () => {
    const { params } = setup({ getSelectionScope: vi.fn(() => ["n1"]) });
    const input = document.createElement("input");
    const editor = document.createElement("div");
    editor.className = "cm-editor";
    const inner = document.createElement("div");
    inner.setAttribute("contenteditable", "true");
    editor.appendChild(inner);
    document.body.append(input, editor);
    for (const target of [input, inner]) {
      press({ key: "+" }, target);
      press({ key: "-" }, target);
      press({ key: "?" }, target);
      press({ key: "a" }, target);
      press({ key: "F10", shiftKey: true }, target);
      press({ key: "ArrowLeft" }, target);
      press({ key: "!", code: "Digit1", shiftKey: true }, target);
    }
    expect(params.zoomIn).not.toHaveBeenCalled();
    expect(params.zoomOut).not.toHaveBeenCalled();
    expect(params.fitToScreen).not.toHaveBeenCalled();
    expect(params.openAddStepMenu).not.toHaveBeenCalled();
    expect(params.openNodeContextMenu).not.toHaveBeenCalled();
    expect(params.moveSelection).not.toHaveBeenCalled();
  });

  it("pauses canvas shortcuts while a menu is open (Delete does not delete the step)", () => {
    const { params } = setup({ menuOpen: true, getSelectionScope: vi.fn(() => ["n1"]) });
    press({ key: "Delete" });
    press({ key: "+" });
    press({ key: "ArrowDown" });
    press({ key: "f" });
    expect(params.handleDeleteNodes).not.toHaveBeenCalled();
    expect(params.zoomIn).not.toHaveBeenCalled();
    expect(params.moveSelection).not.toHaveBeenCalled();
    expect(params.onAddNode).not.toHaveBeenCalled();
    press({ key: "Escape" });
    expect(params.closeMenus).toHaveBeenCalled();
  });

  it("ignores keys coming from inside any menu (e.g. a step's own menu)", () => {
    const { params } = setup({ getSelectionScope: vi.fn(() => ["n1"]) });
    const menu = document.createElement("div");
    menu.setAttribute("role", "menu");
    const item = document.createElement("button");
    item.setAttribute("role", "menuitem");
    menu.appendChild(item);
    document.body.appendChild(menu);
    press({ key: "Delete" }, item);
    press({ key: "ArrowDown" }, item);
    expect(params.handleDeleteNodes).not.toHaveBeenCalled();
    expect(params.moveSelection).not.toHaveBeenCalled();
  });

  describe("picked connection", () => {
    it("Delete and Backspace remove it and never delete steps or a frame", () => {
      const onDeleteEdge = vi.fn();
      const { params } = setup({
        selectedEdgeId: "e1",
        onDeleteEdge,
        selectedFrameId: "f1",
        getSelectionScope: vi.fn(() => ["n1"]),
      });
      press({ key: "Delete" });
      press({ key: "Backspace" });
      expect(onDeleteEdge).toHaveBeenCalledTimes(2);
      expect(onDeleteEdge).toHaveBeenCalledWith("e1");
      expect(params.handleDeleteNodes).not.toHaveBeenCalled();
      expect(params.onDeleteFrame).not.toHaveBeenCalled();
    });

    it("does nothing in a text field, on a control, with a menu open or in presentation mode", () => {
      const onDeleteEdge = vi.fn();
      const field = document.createElement("input");
      const button = document.createElement("button");
      canvas.append(field, button);
      const { rerender, params } = setup({ selectedEdgeId: "e1", onDeleteEdge });
      press({ key: "Delete" }, field);
      press({ key: "Delete" }, button);
      rerender({ ...params, menuOpen: true });
      press({ key: "Delete" });
      rerender({ ...params, presentationMode: true });
      press({ key: "Delete" });
      expect(onDeleteEdge).not.toHaveBeenCalled();
    });

    it("with no connection picked, Delete still deletes the selected steps", () => {
      const { params } = setup({ onDeleteEdge: vi.fn(), getSelectionScope: vi.fn(() => ["n1"]) });
      press({ key: "Delete" });
      expect(params.handleDeleteNodes).toHaveBeenCalledWith(["n1"]);
    });
  });

  it("ignores every canvas shortcut while a modal dialog is open", () => {
    const { params } = setup({ getSelectionScope: vi.fn(() => ["n1"]) });
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    document.body.appendChild(dialog);
    press({ key: "Delete" });
    press({ key: "+" });
    press({ key: "a" });
    press({ key: "z", metaKey: true });
    expect(params.handleDeleteNodes).not.toHaveBeenCalled();
    expect(params.zoomIn).not.toHaveBeenCalled();
    expect(params.openAddStepMenu).not.toHaveBeenCalled();
    expect(params.undoCanvas).not.toHaveBeenCalled();
  });

  it("ignores keys a component already handled", () => {
    const { params } = setup();
    const event = new KeyboardEvent("keydown", { key: "+", bubbles: true, cancelable: true });
    event.preventDefault();
    document.body.dispatchEvent(event);
    expect(params.zoomIn).not.toHaveBeenCalled();
  });
});

describe("useCanvasShortcuts — existing keys still work", () => {
  it("handles undo, delete, tools and step letters", () => {
    const { params } = setup({ getSelectionScope: vi.fn(() => ["n1"]) });
    press({ key: "z", metaKey: true });
    press({ key: "Delete" });
    press({ key: "h" });
    press({ key: "v" });
    press({ key: "f" });
    expect(params.undoCanvas).toHaveBeenCalled();
    expect(params.handleDeleteNodes).toHaveBeenCalledWith(["n1"]);
    expect(params.setActiveTool).toHaveBeenNthCalledWith(1, "hand");
    expect(params.setActiveTool).toHaveBeenNthCalledWith(2, "select");
    expect(params.onAddNode).toHaveBeenCalledWith("from", expect.any(Object));
  });
});

describe("useCanvasShortcuts — focus rules", () => {
  /** The real structure: <main id="lienzo" tabindex="-1"><div canvas><div data-node-id tabindex=0>…</div></div></main>. */
  function buildApp() {
    const main = document.createElement("main");
    main.id = "lienzo";
    main.tabIndex = -1;
    const realCanvas = document.createElement("div");
    const step = document.createElement("div");
    step.setAttribute("data-node-id", "n1");
    step.tabIndex = 0;
    const summary = document.createElement("summary");
    const details = document.createElement("details");
    details.appendChild(summary);
    const link = document.createElement("a");
    link.href = "#detalle";
    step.append(details, link);
    realCanvas.appendChild(step);
    main.appendChild(realCanvas);
    const sidebar = document.createElement("aside");
    const pageButton = document.createElement("button");
    pageButton.type = "button";
    const listText = document.createElement("span");
    const option = document.createElement("div");
    option.setAttribute("role", "option");
    option.tabIndex = -1;
    sidebar.append(pageButton, listText, option);
    document.body.append(sidebar, main);
    return { main, realCanvas, step, summary, link, pageButton, listText, option };
  }

  it("treats <main id=lienzo> (focused after a click on the canvas) as canvas focus: arrows and Shift+F10 act", () => {
    const { main, realCanvas } = buildApp();
    expect(isCanvasFocus(main, realCanvas)).toBe(true);
    const { params } = setup({ canvasRef: { current: realCanvas }, getSelectionScope: vi.fn(() => ["n1"]) });
    main.focus();
    press({ key: "ArrowRight", shiftKey: true }, main);
    press({ key: "F10", shiftKey: true }, main);
    press({ key: "Delete" }, main);
    expect(params.moveSelection).toHaveBeenCalledWith(50, 0, ["n1"]);
    expect(params.openNodeContextMenu).toHaveBeenCalledWith("n1");
    expect(params.handleDeleteNodes).toHaveBeenCalledWith(["n1"]);
  });

  it("moves the selection from a focused step root", () => {
    const { realCanvas, step } = buildApp();
    const { params } = setup({ canvasRef: { current: realCanvas }, getSelectionScope: vi.fn(() => ["n1"]) });
    press({ key: "ArrowDown" }, step);
    expect(params.moveSelection).toHaveBeenCalledWith(0, 10, ["n1"]);
  });

  it("pans the canvas with the arrows when nothing is selected (Shift = 160px)", () => {
    const { main, realCanvas } = buildApp();
    const { params } = setup({ canvasRef: { current: realCanvas } });
    press({ key: "ArrowRight" }, main);
    press({ key: "ArrowUp", shiftKey: true }, main);
    expect(params.panBy).toHaveBeenNthCalledWith(1, -40, 0);
    expect(params.panBy).toHaveBeenNthCalledWith(2, 0, 160);
    expect(params.moveSelection).not.toHaveBeenCalled();
  });

  it("ignores Space, letters, Delete and arrows while a <summary> or a link inside a step has focus", () => {
    const { realCanvas, summary, link } = buildApp();
    const { params } = setup({ canvasRef: { current: realCanvas }, getSelectionScope: vi.fn(() => ["n1"]) });
    for (const target of [summary, link]) {
      const space = new KeyboardEvent("keydown", { key: " ", code: "Space", bubbles: true, cancelable: true });
      target.dispatchEvent(space);
      expect(space.defaultPrevented).toBe(false);
      press({ key: "f" }, target);
      press({ key: "a" }, target);
      press({ key: "Delete" }, target);
      press({ key: "Backspace" }, target);
      press({ key: "ArrowLeft" }, target);
    }
    expect(params.setSpacePressed).not.toHaveBeenCalled();
    expect(params.onAddNode).not.toHaveBeenCalled();
    expect(params.openAddStepMenu).not.toHaveBeenCalled();
    expect(params.handleDeleteNodes).not.toHaveBeenCalled();
    expect(params.moveSelection).not.toHaveBeenCalled();
    expect(params.panBy).not.toHaveBeenCalled();
  });

  it("undoes and redoes with focus on a sidebar button, but keeps native undo in text fields", () => {
    const { realCanvas, pageButton } = buildApp();
    const input = document.createElement("input");
    document.body.appendChild(input);
    const { params } = setup({ canvasRef: { current: realCanvas } });
    pageButton.focus();
    press({ key: "z", metaKey: true }, pageButton);
    press({ key: "z", ctrlKey: true, shiftKey: true }, pageButton);
    press({ key: "y", ctrlKey: true }, pageButton);
    expect(params.undoCanvas).toHaveBeenCalledTimes(1);
    expect(params.redoCanvas).toHaveBeenCalledTimes(2);

    const native = new KeyboardEvent("keydown", { key: "z", metaKey: true, bubbles: true, cancelable: true });
    input.dispatchEvent(native);
    expect(native.defaultPrevented).toBe(false);
    expect(params.undoCanvas).toHaveBeenCalledTimes(1);
  });

  it("leaves the arrows to a sidebar list the person just clicked", () => {
    const { realCanvas, listText, option, step } = buildApp();
    const { params } = setup({ canvasRef: { current: realCanvas }, getSelectionScope: vi.fn(() => ["n1"]) });
    // Focus on a widget of the sidebar.
    press({ key: "ArrowDown" }, option);
    // A click on plain text of the sidebar leaves focus on <body>.
    fireEvent.pointerDown(listText);
    press({ key: "ArrowDown" });
    expect(params.moveSelection).not.toHaveBeenCalled();
    expect(params.panBy).not.toHaveBeenCalled();
    // Back on the canvas, the arrows act again.
    fireEvent.pointerDown(step);
    press({ key: "ArrowDown" });
    expect(params.moveSelection).toHaveBeenCalledWith(0, 10, ["n1"]);
  });

  it("Shift+0 is always 100 %, also when the layout types \"=\" with it", () => {
    const { params } = setup();
    press({ key: "=", code: "Digit0", shiftKey: true });
    press({ key: ")", code: "Digit0", shiftKey: true });
    expect(params.zoomReset).toHaveBeenCalledTimes(2);
    expect(params.zoomIn).not.toHaveBeenCalled();
    press({ key: "+", code: "NumpadAdd" });
    press({ key: "+", code: "BracketRight" });
    expect(params.zoomIn).toHaveBeenCalledTimes(2);
  });

  it("adds a step by letter at the centre of the visible area", () => {
    const { params } = setup();
    press({ key: "f" });
    expect(params.onAddNode).toHaveBeenCalledWith("from", { x: 440, y: 300 });
  });
});

describe("useCanvasShortcuts — one canvas-focus rule (S13)", () => {
  it("after a press on sidebar text, Delete, Backspace, letters, tools and Space do nothing; global keys still work", () => {
    const main = document.createElement("main");
    main.id = "lienzo";
    main.tabIndex = -1;
    main.appendChild(canvas);
    const sidebarText = document.createElement("span");
    document.body.append(sidebarText, main);
    const { params } = setup({ getSelectionScope: vi.fn(() => ["n1"]) });
    fireEvent.pointerDown(sidebarText);
    const space = new KeyboardEvent("keydown", { key: " ", code: "Space", bubbles: true, cancelable: true });
    document.body.dispatchEvent(space);
    press({ key: "Delete" });
    press({ key: "Backspace" });
    press({ key: "f" });
    press({ key: "a" });
    press({ key: "h" });
    press({ key: "v" });
    press({ key: "Escape" });
    expect(space.defaultPrevented).toBe(false);
    expect(params.setSpacePressed).not.toHaveBeenCalled();
    expect(params.handleDeleteNodes).not.toHaveBeenCalled();
    expect(params.onAddNode).not.toHaveBeenCalled();
    expect(params.openAddStepMenu).not.toHaveBeenCalled();
    expect(params.setActiveTool).not.toHaveBeenCalled();
    expect(params.clearSelection).not.toHaveBeenCalled();
    // Undo/redo, help, zoom and copy/paste stay global (D2).
    press({ key: "z", metaKey: true });
    press({ key: "+" });
    press({ key: "c", ctrlKey: true });
    press({ key: "v", ctrlKey: true });
    expect(params.undoCanvas).toHaveBeenCalled();
    expect(params.zoomIn).toHaveBeenCalled();
    expect(params.handleCopySelection).toHaveBeenCalledWith(["n1"]);
    expect(params.handlePasteSelection).toHaveBeenCalled();
    // Back on the canvas, the canvas keys act again.
    fireEvent.pointerDown(canvas);
    press({ key: "Delete" });
    expect(params.handleDeleteNodes).toHaveBeenCalledWith(["n1"]);
  });
});

describe("useCanvasShortcuts — the focused step (S12) and Escape (S11)", () => {
  function buildSteps(ids: string[]) {
    const main = document.createElement("main");
    main.id = "lienzo";
    main.tabIndex = -1;
    main.appendChild(canvas);
    document.body.appendChild(main);
    const steps = ids.map((id) => {
      const step = document.createElement("div");
      step.setAttribute("data-node-id", id);
      step.tabIndex = 0;
      canvas.appendChild(step);
      return step;
    });
    return { main, steps };
  }

  /** A selection that the hook can clear, like the real one. */
  function selectionOf(initial: string[]) {
    let selected = [...initial];
    return {
      getSelectionScope: vi.fn((nodeId?: string) => {
        if (nodeId) return selected.includes(nodeId) && selected.length > 1 ? selected : [nodeId];
        return selected;
      }),
      clearSelection: vi.fn(() => {
        selected = [];
      }),
    };
  }

  it("Shift+F10 opens the menu of the focused step, not of the first selected one", () => {
    const { steps } = buildSteps(["n1", "n2"]);
    const { params } = setup(selectionOf(["n1", "n2"]));
    steps[1].focus();
    press({ key: "F10", shiftKey: true }, steps[1]);
    press({ key: "ContextMenu" }, steps[1]);
    expect(params.openNodeContextMenu).toHaveBeenNthCalledWith(1, "n2");
    expect(params.openNodeContextMenu).toHaveBeenNthCalledWith(2, "n2");
  });

  it("arrows and Delete on a focused step that is not selected act on that step only", () => {
    const { steps } = buildSteps(["n1", "n2", "n3"]);
    const { params } = setup(selectionOf(["n1"]));
    press({ key: "ArrowLeft" }, steps[2]);
    press({ key: "Delete" }, steps[2]);
    expect(params.moveSelection).toHaveBeenCalledWith(-10, 0, ["n3"]);
    expect(params.handleDeleteNodes).toHaveBeenCalledWith(["n3"]);
    expect(params.panBy).not.toHaveBeenCalled();
  });

  it("arrows on a focused step that belongs to the selection move the whole selection", () => {
    const { steps } = buildSteps(["n1", "n2"]);
    const { params } = setup(selectionOf(["n1", "n2"]));
    press({ key: "ArrowDown" }, steps[1]);
    expect(params.moveSelection).toHaveBeenCalledWith(0, 10, ["n1", "n2"]);
  });

  it("Escape (no menu open) clears the selection and, from a step, moves focus to the canvas; then the arrows pan", () => {
    const { main, steps } = buildSteps(["n1"]);
    const { params } = setup(selectionOf(["n1"]));
    steps[0].focus();
    press({ key: "ArrowRight" }, steps[0]);
    expect(params.moveSelection).toHaveBeenCalledTimes(1);

    press({ key: "Escape" }, steps[0]);
    expect(params.closeMenus).toHaveBeenCalled();
    expect(params.clearSelection).toHaveBeenCalledTimes(1);
    expect(params.setSelectedFrameId).toHaveBeenCalledWith(null);
    expect(main).toHaveFocus();

    press({ key: "ArrowRight" }, main);
    expect(params.panBy).toHaveBeenCalledWith(-40, 0);
    expect(params.moveSelection).toHaveBeenCalledTimes(1);
  });

  it("Escape in a text field keeps the selection", () => {
    buildSteps(["n1"]);
    const input = document.createElement("input");
    canvas.appendChild(input);
    const { params } = setup(selectionOf(["n1"]));
    press({ key: "Escape" }, input);
    expect(params.clearSelection).not.toHaveBeenCalled();
  });
});

describe("useCanvasShortcuts — keyboard paths for pointer gestures (U12)", () => {
  /** <main id="lienzo"><canvas><step tabindex=0><button/><input/></step>…</canvas></main>, as in the app. */
  function buildSteps(ids: string[]) {
    const main = document.createElement("main");
    main.id = "lienzo";
    main.tabIndex = -1;
    main.appendChild(canvas);
    document.body.appendChild(main);
    const steps = ids.map((id) => {
      const step = document.createElement("div");
      step.setAttribute("data-node-id", id);
      step.tabIndex = 0;
      step.append(document.createElement("button"), document.createElement("input"));
      canvas.appendChild(step);
      return step;
    });
    return { main, steps };
  }
  const selectionOf = (selected: string[]) =>
    vi.fn((nodeId?: string) => (nodeId ? (selected.includes(nodeId) && selected.length > 1 ? selected : [nodeId]) : selected));
  const resizeKeys = (target: Element) => {
    for (const key of ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"]) press({ key, altKey: true, shiftKey: true }, target);
  };

  it("Alt+Shift+arrows resize the focused step by one grid square and do not move it", () => {
    const { steps } = buildSteps(["n1", "n2"]);
    const resizeStep = vi.fn();
    const { params } = setup({ resizeStep, getSelectionScope: selectionOf(["n1", "n2"]) });
    resizeKeys(steps[1]);
    expect(resizeStep.mock.calls).toEqual([
      ["n2", 20, 0],
      ["n2", -20, 0],
      ["n2", 0, 20],
      ["n2", 0, -20],
    ]);
    expect(params.moveSelection).not.toHaveBeenCalled();
    expect(params.panBy).not.toHaveBeenCalled();
  });

  it("from the canvas they resize the only selected step, and nothing with none or several", () => {
    const { main } = buildSteps(["n1", "n2"]);
    const resizeStep = vi.fn();
    const { params, rerender } = setup({ resizeStep, getSelectionScope: selectionOf(["n1"]) });
    press({ key: "ArrowRight", altKey: true, shiftKey: true }, main);
    expect(resizeStep).toHaveBeenCalledWith("n1", 20, 0);
    rerender({ ...params, getSelectionScope: selectionOf(["n1", "n2"]) });
    press({ key: "ArrowRight", altKey: true, shiftKey: true }, main);
    rerender({ ...params, getSelectionScope: selectionOf([]) });
    press({ key: "ArrowRight", altKey: true, shiftKey: true }, main);
    expect(resizeStep).toHaveBeenCalledTimes(1);
  });

  it("Alt+arrows without Shift neither resize nor move; Shift+arrows still move", () => {
    const { steps } = buildSteps(["n1"]);
    const resizeStep = vi.fn();
    const { params } = setup({ resizeStep, getSelectionScope: selectionOf(["n1"]) });
    press({ key: "ArrowRight", altKey: true }, steps[0]);
    expect(resizeStep).not.toHaveBeenCalled();
    expect(params.moveSelection).not.toHaveBeenCalled();
    press({ key: "ArrowRight", shiftKey: true }, steps[0]);
    expect(params.moveSelection).toHaveBeenCalledWith(50, 0, ["n1"]);
    expect(resizeStep).not.toHaveBeenCalled();
  });

  it("resizing does nothing while typing, on a control inside a step, with a menu or a dialog open, or presenting", () => {
    const { steps } = buildSteps(["n1"]);
    const resizeStep = vi.fn();
    const { params, rerender } = setup({ resizeStep, getSelectionScope: selectionOf(["n1"]) });
    resizeKeys(steps[0].querySelector("input")!);
    resizeKeys(steps[0].querySelector("button")!);
    rerender({ ...params, menuOpen: true });
    resizeKeys(steps[0]);
    rerender({ ...params, menuOpen: false, presentationMode: true });
    resizeKeys(steps[0]);
    rerender({ ...params, presentationMode: false });
    const dialog = document.createElement("div");
    dialog.setAttribute("aria-modal", "true");
    document.body.appendChild(dialog);
    resizeKeys(steps[0]);
    expect(resizeStep).not.toHaveBeenCalled();
  });
});

describe("useCanvasShortcuts — selecting several steps from the keyboard (U12)", () => {
  function buildSteps(ids: string[]) {
    const main = document.createElement("main");
    main.id = "lienzo";
    main.tabIndex = -1;
    main.appendChild(canvas);
    document.body.appendChild(main);
    const steps = ids.map((id) => {
      const step = document.createElement("div");
      step.setAttribute("data-node-id", id);
      step.tabIndex = 0;
      step.append(document.createElement("button"), document.createElement("input"));
      canvas.appendChild(step);
      return step;
    });
    return { main, steps };
  }
  const extras = () => ({ toggleStepSelection: vi.fn(), selectAllSteps: vi.fn() });
  const shiftSpace = (target: Element, init: KeyboardEventInit = {}) =>
    press({ key: " ", code: "Space", shiftKey: true, ...init }, target);

  it("Shift+Space on a focused step toggles it in the selection instead of starting the temporary hand", () => {
    const { main, steps } = buildSteps(["n1"]);
    const { params } = setup(extras());
    const event = new KeyboardEvent("keydown", { key: " ", code: "Space", shiftKey: true, bubbles: true, cancelable: true });
    steps[0].dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(params.toggleStepSelection).toHaveBeenCalledWith("n1");
    expect(params.setSpacePressed).not.toHaveBeenCalled();
    // A held key does not toggle again; plain Space, and Shift+Space away from a step, keep the hand.
    shiftSpace(steps[0], { repeat: true });
    expect(params.toggleStepSelection).toHaveBeenCalledTimes(1);
    press({ key: " ", code: "Space" }, steps[0]);
    shiftSpace(main);
    expect(params.setSpacePressed).toHaveBeenCalledTimes(2);
    expect(params.toggleStepSelection).toHaveBeenCalledTimes(1);
  });

  it("Ctrl/⌘+A selects every step with focus on the canvas or on a step, and is left to the browser elsewhere", () => {
    const { main, steps } = buildSteps(["n1"]);
    const outside = document.createElement("button");
    document.body.appendChild(outside);
    const { params } = setup(extras());
    press({ key: "a", ctrlKey: true }, main);
    press({ key: "A", metaKey: true }, steps[0]);
    expect(params.selectAllSteps).toHaveBeenCalledTimes(2);
    expect(params.openAddStepMenu).not.toHaveBeenCalled();
    for (const target of [steps[0].querySelector("input")!, steps[0].querySelector("button")!, outside]) {
      const event = new KeyboardEvent("keydown", { key: "a", ctrlKey: true, bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }
    expect(params.selectAllSteps).toHaveBeenCalledTimes(2);
  });

  it("Ctrl/⌘+A on <body> after a press outside the canvas (sidebar text) is left to the browser", () => {
    buildSteps(["n1"]);
    const sidebarText = document.createElement("p");
    document.body.appendChild(sidebarText);
    const { params } = setup(extras());
    fireEvent.pointerDown(sidebarText);
    const event = new KeyboardEvent("keydown", { key: "a", ctrlKey: true, bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(params.selectAllSteps).not.toHaveBeenCalled();
  });

  it("Shift+Space with Ctrl, Alt or ⌘ does not toggle, and Ctrl/⌘+Shift+A does not select every step", () => {
    const { steps } = buildSteps(["n1"]);
    const { params } = setup(extras());
    shiftSpace(steps[0], { ctrlKey: true });
    shiftSpace(steps[0], { altKey: true });
    shiftSpace(steps[0], { metaKey: true });
    press({ key: "A", ctrlKey: true, shiftKey: true }, steps[0]);
    press({ key: "A", metaKey: true, shiftKey: true }, steps[0]);
    expect(params.toggleStepSelection).not.toHaveBeenCalled();
    expect(params.selectAllSteps).not.toHaveBeenCalled();
  });

  it("neither acts while typing, on a control inside a step, with a menu or a dialog open, or presenting", () => {
    const { steps } = buildSteps(["n1"]);
    const { params, rerender } = setup(extras());
    const both = (target: Element) => {
      shiftSpace(target);
      press({ key: "a", ctrlKey: true }, target);
    };
    both(steps[0].querySelector("input")!);
    both(steps[0].querySelector("button")!);
    rerender({ ...params, menuOpen: true });
    both(steps[0]);
    rerender({ ...params, menuOpen: false, presentationMode: true });
    both(steps[0]);
    rerender({ ...params, presentationMode: false });
    const dialog = document.createElement("div");
    dialog.setAttribute("aria-modal", "true");
    document.body.appendChild(dialog);
    both(steps[0]);
    expect(params.toggleStepSelection).not.toHaveBeenCalled();
    expect(params.selectAllSteps).not.toHaveBeenCalled();
  });
});

describe("focus helpers", () => {
  it("detects typing targets", () => {
    const textarea = document.createElement("textarea");
    const button = document.createElement("button");
    expect(isTypingTarget(textarea)).toBe(true);
    expect(isTypingTarget(button)).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });

  it("treats body, the canvas and step containers as canvas focus", () => {
    const step = document.createElement("div");
    step.setAttribute("data-node-id", "n1");
    step.tabIndex = 0;
    canvas.appendChild(step);
    const outside = document.createElement("button");
    document.body.appendChild(outside);
    expect(isCanvasFocus(document.body, canvas)).toBe(true);
    expect(isCanvasFocus(canvas, canvas)).toBe(true);
    expect(isCanvasFocus(step, canvas)).toBe(true);
    expect(isCanvasFocus(outside, canvas)).toBe(false);
    expect(isCanvasFocus(document.body, canvas, true)).toBe(false);
  });

  it("detects controls but not canvas wrappers or step roots", () => {
    const main = document.createElement("main");
    main.tabIndex = -1;
    main.appendChild(canvas);
    document.body.appendChild(main);
    const step = document.createElement("div");
    step.setAttribute("data-node-id", "n1");
    step.tabIndex = 0;
    const summary = document.createElement("summary");
    const tab = document.createElement("div");
    tab.setAttribute("role", "tab");
    step.append(summary, tab);
    canvas.appendChild(step);
    expect(isControlTarget(main, canvas)).toBe(false);
    expect(isControlTarget(step, canvas)).toBe(false);
    expect(isControlTarget(summary, canvas)).toBe(true);
    expect(isControlTarget(tab, canvas)).toBe(true);
  });
});
