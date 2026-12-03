import type { PointerEvent as ReactPointerEvent } from "react";

/**
 * Touch and pen reach the canvas through pointer events. The mouse keeps its mouse handlers, whose
 * preventDefault on mousedown stops native text drag (F-016), so these helpers ignore mouse pointers.
 */
export function isTouchPointer(event: { pointerType?: string }): boolean {
  return event.pointerType === "touch" || event.pointerType === "pen";
}

export function touchOnly<T extends Element>(handler: (event: ReactPointerEvent<T>) => void) {
  return (event: ReactPointerEvent<T>) => {
    if (isTouchPointer(event)) handler(event);
  };
}
