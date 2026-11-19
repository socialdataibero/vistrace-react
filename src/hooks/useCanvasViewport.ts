import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  fitViewportToBounds,
  panViewportByWheel,
  screenToCanvasPoint,
  type CanvasViewportBounds,
  type CanvasViewportState,
  zoomViewportAroundPoint,
} from "@/lib/canvasViewport";
import {
  computeVisibleArea,
  fitViewportToContent,
  nextZoomStep,
  panToReveal,
  prevZoomStep,
  zoomViewportAtCenter,
  zoomViewportTo,
  type VisibleArea,
} from "@/lib/canvasZoom";
import { notifyCanvasViewportChange } from "@/lib/canvasViewportEvents";
import { CanvasFrame } from "@/types/canvas";

/**
 * Asks the canvas to bring a step into view once it is rendered (a step that was just added).
 * `token` is unique per request: the same token is applied at most once.
 * `select` makes it the single selected step (the bottom toolbar).
 */
export interface CanvasRevealRequest {
  nodeId: string;
  token: number;
  select?: boolean;
}

interface UseCanvasViewportParams {
  currentPageId: string;
  visibleFrames: CanvasFrame[];
  activePresentationFrame: CanvasFrame | null;
  activeLinkedNodeIds: string[];
  presentationMode: boolean;
  getSelectionBounds: (nodeIds: string[]) => CanvasViewportBounds | null;
  setSelectedFrameId: (frameId: string | null) => void;
  setNodeSelection: (nodeIds: string[]) => void;
  revealRequest?: CanvasRevealRequest | null;
  /** False when the step is not on the current page or the canvas is not interactive: the request is dropped. */
  canRevealNode?: (nodeId: string) => boolean;
}

export function useCanvasViewport({
  currentPageId,
  visibleFrames,
  activePresentationFrame,
  activeLinkedNodeIds,
  presentationMode,
  getSelectionBounds,
  setSelectedFrameId,
  setNodeSelection,
  revealRequest = null,
  canRevealNode = alwaysRevealable,
}: UseCanvasViewportParams) {
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [isPanning, setIsPanning] = useState(false);
  const [spacePressed, setSpacePressed] = useState(false);
  const [lastMouse, setLastMouse] = useState({ x: 0, y: 0 });
  const canvasRef = useRef<HTMLDivElement>(null);
  const initialViewportFocusKeyRef = useRef<string | null>(null);
  // Latest viewport for the native wheel/gesture listeners, which outlive a single render.
  const viewportRef = useRef<CanvasViewportState>({ pan, zoom });

  useLayoutEffect(() => {
    viewportRef.current = { pan, zoom };
  }, [pan, zoom]);

  const applyViewport = useCallback((viewport: CanvasViewportState) => {
    viewportRef.current = viewport;
    setPan(viewport.pan);
    setZoom(viewport.zoom);
  }, []);

  const screenToCanvas = useCallback((screenX: number, screenY: number) => ({
    ...screenToCanvasPoint(
      { pan, zoom },
      { x: screenX, y: screenY }
    ),
  }), [pan, zoom]);

  const applyViewportFocus = useCallback((
    focusKey: string,
    bounds: CanvasViewportBounds,
    padding: number,
    onFocused?: () => void
  ) => {
    if (!canvasRef.current) return;
    if (initialViewportFocusKeyRef.current === focusKey) return;

    const rect = canvasRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const viewport = fitViewportToBounds(
      { width: rect.width, height: rect.height },
      bounds,
      padding
    );

    setZoom(viewport.zoom);
    setPan(viewport.pan);
    onFocused?.();
    initialViewportFocusKeyRef.current = focusKey;
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const targetNodeIds = (params.get("nodes") ?? "")
      .split(",")
      .map((nodeId) => nodeId.trim())
      .filter(Boolean);
    if (targetNodeIds.length > 0) return;

    const targetFrameId = params.get("frame");
    if (!targetFrameId) return;

    const frame = visibleFrames.find((entry) => entry.id === targetFrameId);
    if (!frame) return;

    const focusKey = `${currentPageId}:${targetFrameId}`;
    applyViewportFocus(
      focusKey,
      {
        minX: frame.x,
        minY: frame.y,
        maxX: frame.x + frame.width,
        maxY: frame.y + frame.height,
      },
      80,
      () => setSelectedFrameId(frame.id)
    );
  }, [applyViewportFocus, currentPageId, setSelectedFrameId, visibleFrames]);

  useEffect(() => {
    if (activePresentationFrame || activeLinkedNodeIds.length === 0) {
      return;
    }

    const bounds = getSelectionBounds(activeLinkedNodeIds);
    if (!bounds) return;

    applyViewportFocus(
      `${currentPageId}:nodes:${activeLinkedNodeIds.join(",")}:${presentationMode ? "present" : "canvas"}`,
      bounds,
      100,
      () => {
        setSelectedFrameId(null);
        if (!presentationMode) {
          setNodeSelection(activeLinkedNodeIds);
        }
      }
    );
  }, [
    activeLinkedNodeIds,
    activePresentationFrame,
    applyViewportFocus,
    currentPageId,
    getSelectionBounds,
    presentationMode,
    setNodeSelection,
    setSelectedFrameId,
  ]);

  // React registers `wheel` as a passive listener, so preventDefault there cannot stop the browser
  // from zooming the whole page on pinch / Ctrl+wheel. Native non-passive listeners can.
  useEffect(() => {
    const element = canvasRef.current;
    if (!element) return;

    const handleWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        notifyCanvasViewportChange();
        const rect = element.getBoundingClientRect();
        applyViewport(
          zoomViewportAroundPoint(
            viewportRef.current,
            { x: event.clientX - rect.left, y: event.clientY - rect.top },
            event.deltaY
          )
        );
        return;
      }

      if (targetKeepsWheel(event.target, element, event.deltaX, event.deltaY)) return;

      event.preventDefault();
      notifyCanvasViewportChange();
      applyViewport(panViewportByWheel(viewportRef.current, { x: event.deltaX, y: event.deltaY }));
    };

    // Safari reports trackpad pinch as non-standard gesture events instead of ctrl+wheel.
    let gestureStartZoom = 1;
    const handleGestureStart = (event: Event) => {
      event.preventDefault();
      gestureStartZoom = viewportRef.current.zoom;
    };
    const handleGestureChange = (event: Event) => {
      event.preventDefault();
      const gesture = event as Event & { scale?: number; clientX?: number; clientY?: number };
      if (typeof gesture.scale !== "number") return;
      notifyCanvasViewportChange();
      const rect = element.getBoundingClientRect();
      const anchor = {
        x: (gesture.clientX ?? rect.left + rect.width / 2) - rect.left,
        y: (gesture.clientY ?? rect.top + rect.height / 2) - rect.top,
      };
      applyViewport(zoomViewportTo(viewportRef.current, anchor, gestureStartZoom * gesture.scale));
    };
    const preventGesture = (event: Event) => event.preventDefault();

    element.addEventListener("wheel", handleWheel, { passive: false });
    element.addEventListener("gesturestart", handleGestureStart);
    element.addEventListener("gesturechange", handleGestureChange);
    element.addEventListener("gestureend", preventGesture);
    return () => {
      element.removeEventListener("wheel", handleWheel);
      element.removeEventListener("gesturestart", handleGestureStart);
      element.removeEventListener("gesturechange", handleGestureChange);
      element.removeEventListener("gestureend", preventGesture);
    };
  }, [applyViewport]);

  /** Canvas area not covered by the sidebar, the bottom bar or the top-right cluster. */
  const getVisibleArea = useCallback((): Required<VisibleArea> => {
    const element = canvasRef.current;
    if (!element) return { left: 0, top: 0, width: 0, height: 0 };
    return readVisibleArea(element);
  }, []);

  /** Zooms to a level keeping the centre of the visible canvas fixed. */
  const zoomAtCenter = useCallback((level: number) => {
    notifyCanvasViewportChange();
    applyViewport(zoomViewportAtCenter(viewportRef.current, getVisibleArea(), level));
  }, [applyViewport, getVisibleArea]);

  /** Moves the view by a screen-pixel delta (positive x = content moves right). */
  const panBy = useCallback((dx: number, dy: number) => {
    notifyCanvasViewportChange();
    const { pan: current, zoom: currentZoom } = viewportRef.current;
    applyViewport({ zoom: currentZoom, pan: { x: current.x + dx, y: current.y + dy } });
  }, [applyViewport]);

  // Keyboard focus that lands on a step root or on a control inside a step pans the canvas just enough
  // to show the FOCUSED ELEMENT (the whole step when the root itself has focus and the step fits).
  // Nothing moves when it is already visible. Pointer focus never pans (the person is already looking there).
  useEffect(() => {
    const element = canvasRef.current;
    if (!element) return;
    let lastPointerDown = 0;
    const handlePointerDown = () => {
      lastPointerDown = Date.now();
    };
    const handleFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (!isKeyboardFocus(target, lastPointerDown)) return;
      const step = target.closest<HTMLElement>("[data-node-id]");
      if (!step || !element.contains(step)) return;
      const canvasRect = element.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      const next = panToReveal(
        viewportRef.current.pan,
        {
          left: targetRect.left - canvasRect.left,
          top: targetRect.top - canvasRect.top,
          width: targetRect.width,
          height: targetRect.height,
        },
        readVisibleArea(element),
        target === step ? REVEAL_STEP_MARGIN : REVEAL_CONTROL_MARGIN
      );
      if (!next) return;
      notifyCanvasViewportChange();
      applyViewport({ zoom: viewportRef.current.zoom, pan: next });
    };
    element.addEventListener("pointerdown", handlePointerDown, true);
    element.addEventListener("mousedown", handlePointerDown, true);
    element.addEventListener("focusin", handleFocusIn);
    return () => {
      element.removeEventListener("pointerdown", handlePointerDown, true);
      element.removeEventListener("mousedown", handlePointerDown, true);
      element.removeEventListener("focusin", handleFocusIn);
    };
  }, [applyViewport]);

  // A step that was just added is brought into the visible area once its element is in the DOM (it may
  // render on a later commit than the request). Each token is handled once, so a later pan by the person
  // is never undone. Same pan rule and margin as the keyboard-focus reveal above; the zoom does not change.
  const handledRevealTokenRef = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (!revealRequest || handledRevealTokenRef.current === revealRequest.token) return;
    const { nodeId, token } = revealRequest;
    let frame = 0;
    let attempts = 0;
    const attempt = () => {
      const element = canvasRef.current;
      if (!element || !canRevealNode(nodeId)) {
        handledRevealTokenRef.current = token;
        return;
      }
      const step = findStepElement(element, nodeId);
      if (!step) {
        attempts += 1;
        if (attempts > REVEAL_MAX_FRAMES) handledRevealTokenRef.current = token;
        else frame = window.requestAnimationFrame(attempt);
        return;
      }
      handledRevealTokenRef.current = token;
      const canvasRect = element.getBoundingClientRect();
      const stepRect = step.getBoundingClientRect();
      const next = panToReveal(
        viewportRef.current.pan,
        {
          left: stepRect.left - canvasRect.left,
          top: stepRect.top - canvasRect.top,
          width: stepRect.width,
          height: stepRect.height,
        },
        readVisibleArea(element),
        REVEAL_STEP_MARGIN
      );
      if (!next) return;
      notifyCanvasViewportChange();
      applyViewport({ zoom: viewportRef.current.zoom, pan: next });
    };
    attempt();
    return () => window.cancelAnimationFrame(frame);
  }, [applyViewport, canRevealNode, revealRequest]);

  const zoomIn = useCallback(() => {
    zoomAtCenter(nextZoomStep(viewportRef.current.zoom));
  }, [zoomAtCenter]);

  const zoomOut = useCallback(() => {
    zoomAtCenter(prevZoomStep(viewportRef.current.zoom));
  }, [zoomAtCenter]);

  /** Frames the given rectangles; returns false when there is nothing to frame. */
  const fitToBounds = useCallback((bounds: Array<CanvasViewportBounds | null | undefined>) => {
    const viewport = fitViewportToContent(getVisibleArea(), bounds);
    if (!viewport) return false;
    notifyCanvasViewportChange();
    applyViewport(viewport);
    return true;
  }, [applyViewport, getVisibleArea]);

  return {
    canvasRef,
    pan,
    setPan,
    zoom,
    setZoom,
    isPanning,
    setIsPanning,
    spacePressed,
    setSpacePressed,
    lastMouse,
    setLastMouse,
    screenToCanvas,
    zoomAtCenter,
    zoomIn,
    zoomOut,
    fitToBounds,
    getVisibleArea,
    panBy,
  };
}

const REVEAL_STEP_MARGIN = 24;
const REVEAL_CONTROL_MARGIN = 16;
/** Frames to wait for the element of a step that was just added before giving up on revealing it. */
const REVEAL_MAX_FRAMES = 10;

function alwaysRevealable() {
  return true;
}

function findStepElement(root: HTMLElement, nodeId: string): HTMLElement | null {
  for (const element of root.querySelectorAll<HTMLElement>("[data-node-id]")) {
    if (element.dataset.nodeId === nodeId) return element;
  }
  return null;
}

/** Pointer presses this recent mean the focus came from the pointer, not from the keyboard. */
const POINTER_FOCUS_WINDOW_MS = 800;

function isKeyboardFocus(target: HTMLElement, lastPointerDown: number): boolean {
  if (Date.now() - lastPointerDown < POINTER_FOCUS_WINDOW_MS) return false;
  try {
    return target.matches(":focus-visible");
  } catch {
    return true;
  }
}

/** Width the docked sidebar takes over the canvas (`--vt-sidebar-w` on `.vt-app`; 0 when collapsed or an overlay). */
function readSidebarInset(element: HTMLElement, canvasLeft: number): number {
  const app = element.closest<HTMLElement>(".vt-app");
  if (!app || typeof window === "undefined") return 0;
  const width = Number.parseFloat(window.getComputedStyle(app).getPropertyValue("--vt-sidebar-w"));
  if (!Number.isFinite(width) || width <= 0) return 0;
  return Math.max(0, app.getBoundingClientRect().left + width - canvasLeft);
}

export function readVisibleArea(element: HTMLElement): Required<VisibleArea> {
  const rect = element.getBoundingClientRect();
  return computeVisibleArea({ width: rect.width, height: rect.height }, readSidebarInset(element, rect.left));
}

const KEEPS_WHEEL_SELECTOR = ".node-body, input, textarea, select, .cm-editor, [role='menu'], [role='listbox']";

/**
 * Plain wheel over the body of a step, a form control, an editor or a scrollable panel scrolls that
 * element (as before) instead of panning the canvas.
 */
export function targetKeepsWheel(
  target: EventTarget | null,
  root: HTMLElement,
  deltaX: number,
  deltaY: number
): boolean {
  if (!(target instanceof Element)) return false;
  const keeper = target.closest(KEEPS_WHEEL_SELECTOR);
  if (keeper && root.contains(keeper)) return true;

  for (let node: Element | null = target; node && node !== root; node = node.parentElement) {
    if (!(node instanceof HTMLElement)) continue;
    const style = window.getComputedStyle(node);
    const scrollsY = /(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight;
    const scrollsX = /(auto|scroll)/.test(style.overflowX) && node.scrollWidth > node.clientWidth;
    if (scrollsY && deltaY !== 0) {
      const canMove = deltaY < 0 ? node.scrollTop > 0 : node.scrollTop + node.clientHeight < node.scrollHeight;
      if (canMove) return true;
    }
    if (scrollsX && deltaX !== 0) {
      const canMove = deltaX < 0 ? node.scrollLeft > 0 : node.scrollLeft + node.clientWidth < node.scrollWidth;
      if (canMove) return true;
    }
  }
  return false;
}
