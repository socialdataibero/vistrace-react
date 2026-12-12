import { useEffect, useRef, type RefObject } from "react";
import { KEYBOARD_RESIZE_STEP } from "@/lib/canvasResize";
import { openHelp } from "@/lib/helpState";
import { NodeType } from "@/types/nodes";

interface UseCanvasShortcutsParams {
  canvasRef: RefObject<HTMLDivElement | null>;
  presentationMode: boolean;
  selectedFrameId: string | null;
  getSelectionScope: (nodeId?: string) => string[];
  /** Centre of the visible canvas area (screen pixels relative to the canvas element). */
  getVisibleCenter: () => { x: number; y: number };
  screenToCanvas: (screenX: number, screenY: number) => { x: number; y: number };
  handleCopySelection: (nodeIds: string[]) => Promise<void>;
  handleDuplicateSelection: (nodeIds: string[]) => void;
  handlePasteSelection: () => void;
  handleDeleteNodes: (nodeIds: string[]) => void;
  onDeleteFrame: (frameId: string) => void;
  setSelectedFrameId: (frameId: string | null) => void;
  onAddNode: (type: NodeType, position?: { x: number; y: number }) => string;
  closeMenus: () => void;
  /** Clears the step, frame and connection selection (Escape). */
  clearSelection: () => void;
  /** The connection picked with the pointer, if any: Delete / Backspace remove it (never a step). */
  selectedEdgeId?: string | null;
  onDeleteEdge?: (edgeId: string) => void;
  setActiveTool: (tool: "select" | "hand") => void;
  isEditingTarget: (target: HTMLElement | null) => boolean;
  setSpacePressed: (value: boolean) => void;
  undoCanvas: () => void;
  redoCanvas: () => void;
  toggleFocusMode: () => void;
  nodeShortcuts: Partial<Record<string, NodeType>>;
  /** True while one of the canvas menus is open: canvas shortcuts are paused. */
  menuOpen: boolean;
  zoomIn: () => void;
  zoomOut: () => void;
  zoomReset: () => void;
  fitToScreen: () => void;
  /** Opens the "add step" menu at the centre of the visible canvas. */
  openAddStepMenu: () => void;
  /** Opens the context menu of a step next to it. */
  openNodeContextMenu: (nodeId: string) => void;
  /** Moves steps by a delta in canvas units (the given ids, or the selection). */
  moveSelection: (dx: number, dy: number, nodeIds?: string[]) => void;
  /** Moves the view by a screen-pixel delta. */
  panBy: (dx: number, dy: number) => void;
  /** Alt+Shift+arrows: grows or shrinks a step by a delta in canvas units (its top-left corner stays). */
  resizeStep?: (nodeId: string, dWidth: number, dHeight: number) => void;
  /** Shift+Space on a focused step: adds it to the selection or takes it out. */
  toggleStepSelection?: (nodeId: string) => void;
  /** Ctrl/⌘+A with focus on the canvas: selects every step of the page. */
  selectAllSteps?: () => void;
  /**
   * Whether the selection is still the one built with Shift+Space or Ctrl/⌘+A. While it is, the keys that act
   * on steps act on it even with focus on a step outside it (Escape first to act on a single step).
   */
  isKeyboardSelectionKept?: () => boolean;
}

const ARROW_STEP = 10;
const ARROW_BIG_STEP = 50;
const ARROW_PAN = 40;
const ARROW_BIG_PAN = 160;

const TYPING_SELECTOR =
  "input, textarea, select, .cm-editor, [contenteditable='true'], [contenteditable=''], [role='textbox'], [role='combobox']";

/** Focus is in a field where keys produce text (or pick options): no canvas shortcut may fire. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target instanceof HTMLElement && target.isContentEditable) return true;
  return Boolean(target.closest(TYPING_SELECTOR));
}

const CONTROL_SELECTOR = [
  "input",
  "textarea",
  "select",
  "button",
  "a[href]",
  "[contenteditable='true']",
  ".cm-editor",
  "[role='menu']",
  "[role='listbox']",
  "[role='slider']",
  "[role='grid']",
  "[role='tablist']",
  "[role='toolbar']",
  "[role='tab']",
  "[role='option']",
  "[role='menuitem']",
  "[role='checkbox']",
  "[role='radio']",
  "[role='switch']",
  "[role='treeitem']",
  "summary",
  "[tabindex]:not([data-node-id])",
].join(", ");

/**
 * Focus is on a control (button, link, summary, tab, focusable widget…), where Space, letters, Delete
 * and arrows belong to that control. Elements that only wrap the canvas (e.g. `<main id="lienzo"
 * tabindex="-1">`) and step roots (`[data-node-id]`) are not controls.
 */
export function isControlTarget(target: EventTarget | null, canvas: HTMLElement | null): boolean {
  if (!(target instanceof Element)) return false;
  const control = target.closest(CONTROL_SELECTOR);
  if (!control || control === canvas) return false;
  return !(canvas && control.contains(canvas));
}

/**
 * Focus is "on the canvas": the canvas itself, an element that wraps it (`<main id="lienzo">`), a step
 * root, or <body> when the last pointer press was not outside the canvas (a click on the text of a
 * sidebar list also leaves focus on <body>; the arrows then belong to that list). Never a control.
 * Every canvas-scoped key (Delete/Backspace, tool and step letters, Space, arrows, Shift+F10, Escape
 * clearing the selection) acts only then; undo/redo, help, zoom and copy/paste stay global.
 */
export function isCanvasFocus(
  target: EventTarget | null,
  canvas: HTMLElement | null,
  lastPointerOutsideCanvas = false
): boolean {
  if (!(target instanceof Element)) return !lastPointerOutsideCanvas;
  if (target === document.body || target === document.documentElement) return !lastPointerOutsideCanvas;
  if (!canvas) return false;
  if (target === canvas || target.contains(canvas)) return true;
  if (!canvas.contains(target)) return false;
  return !isControlTarget(target, canvas);
}

function isModalOpen(): boolean {
  return typeof document !== "undefined" && document.querySelector("[aria-modal='true']") !== null;
}

function arrowDelta(key: string, step: number): { dx: number; dy: number } | null {
  switch (key) {
    case "ArrowUp":
      return { dx: 0, dy: -step };
    case "ArrowDown":
      return { dx: 0, dy: step };
    case "ArrowLeft":
      return { dx: -step, dy: 0 };
    case "ArrowRight":
      return { dx: step, dy: 0 };
    default:
      return null;
  }
}

export function useCanvasShortcuts({
  canvasRef,
  presentationMode,
  selectedFrameId,
  getSelectionScope,
  getVisibleCenter,
  screenToCanvas,
  handleCopySelection,
  handleDuplicateSelection,
  handlePasteSelection,
  handleDeleteNodes,
  onDeleteFrame,
  setSelectedFrameId,
  onAddNode,
  closeMenus,
  clearSelection,
  selectedEdgeId = null,
  onDeleteEdge,
  setActiveTool,
  isEditingTarget,
  setSpacePressed,
  undoCanvas,
  redoCanvas,
  toggleFocusMode,
  nodeShortcuts,
  menuOpen,
  zoomIn,
  zoomOut,
  zoomReset,
  fitToScreen,
  openAddStepMenu,
  openNodeContextMenu,
  moveSelection,
  panBy,
  resizeStep,
  toggleStepSelection,
  selectAllSteps,
  isKeyboardSelectionKept,
}: UseCanvasShortcutsParams) {
  const lastPointerOutsideCanvasRef = useRef(false);

  useEffect(() => {
    const handlePointerDown = (event: Event) => {
      const canvas = canvasRef.current;
      lastPointerOutsideCanvasRef.current = !(canvas && event.target instanceof Node && canvas.contains(event.target));
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("mousedown", handlePointerDown, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("mousedown", handlePointerDown, true);
    };
  }, [canvasRef]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      // A modal dialog owns the keyboard (ModalShell handles its own Escape).
      if (isModalOpen()) return;

      const target = e.target as HTMLElement;

      // While a menu is open, keys belong to the menu (Delete must not delete the selected step).
      if (menuOpen || target?.closest?.("[role='menu']")) {
        if (e.key === "Escape") closeMenus();
        return;
      }

      const canvas = canvasRef.current;
      const isTyping = isTypingTarget(target);
      const isEditing = isEditingTarget(target) || isControlTarget(target, canvas);
      const noModifiers = !e.metaKey && !e.ctrlKey && !e.altKey;
      // One rule for every canvas-scoped key. Controls (buttons, links, summaries, tabs…) keep their own
      // keys, and <body> after a press outside the canvas (e.g. on sidebar text) is not the canvas.
      const onCanvas = !isTyping && !isEditing && isCanvasFocus(target, canvas, lastPointerOutsideCanvasRef.current);
      // A focused step root: arrows, Shift+F10 and Delete act on it (or on the selection it belongs to).
      const focusedStep = onCanvas && target instanceof Element ? target.closest<HTMLElement>("[data-node-id]") : null;
      const focusedStepId =
        focusedStep && canvas?.contains(focusedStep) ? focusedStep.getAttribute("data-node-id") : null;
      // Delete and the arrows use this scope (Ctrl/⌘+C and Ctrl/⌘+D, when nothing is selected). A selection built with the keyboard wins
      // over the focused step, so a step that only has focus (or was just taken out) is never the one acted on.
      const keyScope = () =>
        focusedStepId && !isKeyboardSelectionKept?.() ? getSelectionScope(focusedStepId) : getSelectionScope();

      // Shift+Space on a focused step builds a selection of several steps; plain Space keeps the temporary hand.
      if (
        e.code === "Space" && e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey &&
        focusedStepId && !presentationMode && toggleStepSelection
      ) {
        e.preventDefault();
        if (!e.repeat) toggleStepSelection(focusedStepId);
        return;
      }

      if (e.code === "Space" && onCanvas) {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }

      if (e.key === "Escape") {
        closeMenus();
        // No menu or dialog is open here: Escape clears the step / frame selection (also from a control
        // inside the canvas, but never from a text field or from the app chrome around it). On a focused
        // step root it also moves focus to the canvas, so the arrows then move the view.
        if (onCanvas || (!isTyping && canvas !== null && target instanceof Node && canvas.contains(target))) {
          clearSelection();
          setSelectedFrameId(null);
          if (focusedStep && target === focusedStep) {
            document.getElementById("lienzo")?.focus({ preventScroll: true });
          }
        }
        return;
      }

      // View shortcuts also work in presentation mode.
      if (!isTyping && noModifiers) {
        if (e.key === "?") {
          e.preventDefault();
          openHelp("atajos");
          return;
        }
        // By physical key: Shift+0 is 100 % on every layout (on Spanish layouts it types "=").
        if (e.shiftKey && e.code === "Digit0") {
          e.preventDefault();
          zoomReset();
          return;
        }
        if (e.shiftKey && e.code === "Digit1") {
          e.preventDefault();
          fitToScreen();
          return;
        }
        // "+" (its own key, Shift+= on US layouts, or the numpad). An unshifted "=" is the US key that
        // carries "+", kept as an undocumented alias.
        if (e.key === "+" || (e.key === "=" && !e.shiftKey)) {
          e.preventDefault();
          zoomIn();
          return;
        }
        if (e.key === "-") {
          e.preventDefault();
          zoomOut();
          return;
        }
        // Arrows with nothing selected (or while presenting) move the view.
        const panDelta = arrowDelta(e.key, e.shiftKey ? ARROW_BIG_PAN : ARROW_PAN);
        if (panDelta && onCanvas && (presentationMode || (!focusedStepId && getSelectionScope().length === 0))) {
          e.preventDefault();
          // The view moves the way the arrow points, so the content moves the other way.
          panBy(0 - panDelta.dx, 0 - panDelta.dy);
          return;
        }
      }

      if (presentationMode) {
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key === ".") {
        e.preventDefault();
        toggleFocusMode();
        return;
      }

      // Undo / redo work from anywhere except a text field (which keeps its own text undo), including
      // a focused button of the sidebar, toolbar or zoom dock.
      if ((e.metaKey || e.ctrlKey) && !e.altKey) {
        const normalizedKey = e.key.toLowerCase();
        if (normalizedKey === "z" && !isTyping) {
          e.preventDefault();
          if (e.shiftKey) {
            redoCanvas();
          } else {
            undoCanvas();
          }
          return;
        }

        if (normalizedKey === "y" && !isTyping) {
          e.preventDefault();
          redoCanvas();
          return;
        }
      }

      if ((e.key === "Delete" || e.key === "Backspace") && onCanvas) {
        const scope = keyScope();
        // A picked connection goes first: its key press never deletes steps.
        if (selectedEdgeId && onDeleteEdge) {
          e.preventDefault();
          onDeleteEdge(selectedEdgeId);
          return;
        }
        if (scope.length > 0) {
          e.preventDefault();
          handleDeleteNodes(scope);
        } else if (selectedFrameId) {
          e.preventDefault();
          onDeleteFrame(selectedFrameId);
          setSelectedFrameId(null);
        }
      }

      // Alt+Shift+arrows: resize the focused step, or the only selected one when focus is on the canvas.
      if (onCanvas && e.altKey && e.shiftKey && !e.metaKey && !e.ctrlKey && resizeStep) {
        const resizeDelta = arrowDelta(e.key, KEYBOARD_RESIZE_STEP);
        if (resizeDelta) {
          const selection = getSelectionScope();
          const targetId = focusedStepId ?? (selection.length === 1 ? selection[0] : null);
          if (targetId) {
            e.preventDefault();
            resizeStep(targetId, resizeDelta.dx, resizeDelta.dy);
            return;
          }
        }
      }

      if (!isEditing && (e.metaKey || e.ctrlKey) && !e.altKey) {
        const key = e.key.toLowerCase();
        // Copy and duplicate always take the selection (Shift+click can leave focus on a step just taken
        // out of it); only with nothing selected do they take the focused step.
        const selection = getSelectionScope();
        const scope = selection.length > 0 ? selection : keyScope();

        // Only with focus on the canvas: anywhere else Ctrl/⌘+A keeps what the browser does with it.
        if (key === "a" && onCanvas && !e.shiftKey && selectAllSteps) {
          e.preventDefault();
          selectAllSteps();
          return;
        }

        if (key === "c" && scope.length > 0) {
          e.preventDefault();
          void handleCopySelection(scope);
          return;
        }

        if (key === "d" && scope.length > 0) {
          e.preventDefault();
          handleDuplicateSelection(scope);
          return;
        }

        if (key === "v") {
          e.preventDefault();
          handlePasteSelection();
          return;
        }
      }

      if (!isTyping && noModifiers) {
        if ((e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) && onCanvas) {
          e.preventDefault();
          const scope = getSelectionScope();
          if (focusedStepId) {
            openNodeContextMenu(focusedStepId);
          } else if (scope.length > 0) {
            openNodeContextMenu(scope[0]);
          } else {
            openAddStepMenu();
          }
          return;
        }

        const delta = arrowDelta(e.key, e.shiftKey ? ARROW_BIG_STEP : ARROW_STEP);
        if (delta && onCanvas) {
          const scope = keyScope();
          if (scope.length > 0) {
            e.preventDefault();
            moveSelection(delta.dx, delta.dy, scope);
            return;
          }
        }
      }

      if (onCanvas && noModifiers && !e.shiftKey) {
        const key = e.key.toLowerCase();
        if (key === "v") {
          e.preventDefault();
          setActiveTool("select");
          return;
        }

        if (key === "h") {
          e.preventDefault();
          setActiveTool("hand");
          return;
        }

        if (key === "a") {
          e.preventDefault();
          openAddStepMenu();
          return;
        }

        const nodeType = nodeShortcuts[key];
        if (nodeType) {
          e.preventDefault();
          const screenCenter = getVisibleCenter();
          const center = screenToCanvas(screenCenter.x, screenCenter.y);
          onAddNode(nodeType, { x: center.x - 160, y: center.y - 100 });
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        setSpacePressed(false);
      }
    };

    const handleWindowBlur = () => {
      setSpacePressed(false);
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleWindowBlur);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleWindowBlur);
    };
  }, [
    canvasRef,
    clearSelection,
    closeMenus,
    fitToScreen,
    getSelectionScope,
    getVisibleCenter,
    handleCopySelection,
    handleDeleteNodes,
    handleDuplicateSelection,
    isKeyboardSelectionKept,
    handlePasteSelection,
    isEditingTarget,
    menuOpen,
    moveSelection,
    nodeShortcuts,
    onAddNode,
    onDeleteEdge,
    onDeleteFrame,
    openAddStepMenu,
    openNodeContextMenu,
    panBy,
    presentationMode,
    redoCanvas,
    resizeStep,
    screenToCanvas,
    selectAllSteps,
    selectedEdgeId,
    selectedFrameId,
    setActiveTool,
    setSelectedFrameId,
    setSpacePressed,
    toggleFocusMode,
    toggleStepSelection,
    undoCanvas,
    zoomIn,
    zoomOut,
    zoomReset,
  ]);
}
