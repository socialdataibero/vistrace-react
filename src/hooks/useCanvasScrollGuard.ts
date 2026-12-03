import { Dispatch, RefObject, SetStateAction, useEffect } from "react";

type Pan = { x: number; y: number };
type Box = { left: number; top: number; right: number; bottom: number };

// Space kept clear for the title card (top) and the toolbar (bottom; it wraps to two rows on phones).
const MARGIN = 16;
const TOP_CHROME = 72;
const BOTTOM_CHROME = 110;
const BOTTOM_CHROME_NARROW = 232;
const NARROW_WIDTH = 860;

export function canvasReadingArea(view: Box & { width: number }): Box {
  return {
    left: view.left + MARGIN,
    top: view.top + TOP_CHROME,
    right: view.right - MARGIN,
    bottom: view.bottom - (view.width <= NARROW_WIDTH ? BOTTOM_CHROME_NARROW : BOTTOM_CHROME),
  };
}

// How far to pan so `target` lies inside `area`; an element larger than the area aligns to its top-left.
export function getPanToReveal(target: Box, area: Box): Pan {
  const axis = (start: number, end: number, min: number, max: number) => {
    if (start < min || end - start > max - min) return min - start;
    if (end > max) return max - end;
    return 0;
  };
  return {
    x: axis(target.left, target.right, area.left, area.right),
    y: axis(target.top, target.bottom, area.top, area.bottom),
  };
}

// Keyboard focus on an off-screen node made the browser scroll the overflow-hidden containers
// around the canvas, pushing the toolbar and title card out of view with no way back.
// Keep those containers at 0 and pan the canvas to the focused element instead.
export function useCanvasScrollGuard(canvasRef: RefObject<HTMLElement | null>, setPan: Dispatch<SetStateAction<Pan>>) {
  useEffect(() => {
    const handleScroll = (event: Event) => {
      const target = event.target;
      const canvas = canvasRef.current;
      if (!canvas || !(target instanceof HTMLElement) || !target.contains(canvas)) return;
      if (target.scrollLeft) target.scrollLeft = 0;
      if (target.scrollTop) target.scrollTop = 0;
    };
    let frame = 0;
    const handleFocusIn = (event: FocusEvent) => {
      const canvas = canvasRef.current;
      const focused = event.target;
      if (!canvas || !(focused instanceof HTMLElement) || !focused.closest("[data-node-id]") || !canvas.contains(focused)) return;
      cancelAnimationFrame(frame);
      // Wait one frame so any browser scroll has been undone before measuring.
      frame = requestAnimationFrame(() => {
        const view = canvas.getBoundingClientRect();
        const delta = getPanToReveal(focused.getBoundingClientRect(), canvasReadingArea(view));
        if (delta.x || delta.y) setPan((pan) => ({ x: pan.x + delta.x, y: pan.y + delta.y }));
      });
    };
    document.addEventListener("scroll", handleScroll, true);
    document.addEventListener("focusin", handleFocusIn);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("scroll", handleScroll, true);
      document.removeEventListener("focusin", handleFocusIn);
    };
  }, [canvasRef, setPan]);
}
