"use client";

import { useCallback, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { pinchViewport, type CanvasPinchPoints, type CanvasViewportState } from "@/lib/canvasViewport";
import { notifyCanvasViewportChange } from "@/lib/canvasViewportEvents";
import { isTouchPointer } from "@/lib/touchPointer";

interface UseCanvasPinchZoomParams {
  canvasRef: RefObject<HTMLDivElement | null>;
  pan: { x: number; y: number };
  zoom: number;
  setPan: (value: { x: number; y: number }) => void;
  setZoom: (value: number) => void;
  cancelPointerGesture: () => void;
}

interface PinchStart {
  viewport: CanvasViewportState;
  points: CanvasPinchPoints;
  pointerIds: [number, number];
}

/**
 * Tracks touch pointers in the capture phase. A second finger takes over from whatever the first one started
 * (pan, node drag, connection) and zooms around the midpoint until one finger lifts.
 */
export function useCanvasPinchZoom({ canvasRef, pan, zoom, setPan, setZoom, cancelPointerGesture }: UseCanvasPinchZoomParams) {
  const touchesRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<PinchStart | null>(null);

  const toLocal = useCallback((event: ReactPointerEvent) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
  }, [canvasRef]);

  const handlePointerDownCapture = useCallback((event: ReactPointerEvent) => {
    if (!isTouchPointer(event)) return;
    touchesRef.current.set(event.pointerId, toLocal(event));
    if (touchesRef.current.size !== 2) return;

    const [[firstId, first], [secondId, second]] = [...touchesRef.current.entries()];
    cancelPointerGesture();
    pinchRef.current = { viewport: { pan, zoom }, points: [first, second], pointerIds: [firstId, secondId] };
    event.stopPropagation();
  }, [cancelPointerGesture, pan, toLocal, zoom]);

  const handlePointerMoveCapture = useCallback((event: ReactPointerEvent) => {
    if (!isTouchPointer(event) || !touchesRef.current.has(event.pointerId)) return;
    touchesRef.current.set(event.pointerId, toLocal(event));
    const pinch = pinchRef.current;
    if (!pinch) return;

    event.stopPropagation();
    const [a, b] = pinch.pointerIds.map((id) => touchesRef.current.get(id));
    if (!a || !b) return;
    const next = pinchViewport(pinch.viewport, pinch.points, [a, b]);
    setZoom(next.zoom);
    setPan(next.pan);
    notifyCanvasViewportChange();
  }, [setPan, setZoom, toLocal]);

  const handlePointerEndCapture = useCallback((event: ReactPointerEvent) => {
    if (!isTouchPointer(event)) return;
    touchesRef.current.delete(event.pointerId);
    if (!pinchRef.current) return;
    // The lifted finger must not finish a connection or a marquee; the last finger lifting ends the pinch.
    event.stopPropagation();
    if (touchesRef.current.size === 0) pinchRef.current = null;
  }, []);

  return { handlePointerDownCapture, handlePointerMoveCapture, handlePointerEndCapture };
}
