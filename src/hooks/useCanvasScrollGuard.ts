import { Dispatch, RefObject, SetStateAction, useEffect } from "react";

type Pan = { x: number; y: number };

// Keyboard focus on an off-screen node makes the browser scroll the overflow-hidden containers
// around the canvas, which pushes the toolbar and title card out of view with no way back.
// Turn that scroll into a canvas pan and put the containers back at 0.
export function useCanvasScrollGuard(canvasRef: RefObject<HTMLElement | null>, setPan: Dispatch<SetStateAction<Pan>>) {
  useEffect(() => {
    const handleScroll = (event: Event) => {
      const target = event.target;
      const canvas = canvasRef.current;
      if (!canvas || !(target instanceof HTMLElement) || !target.contains(canvas)) return;
      const left = target.scrollLeft;
      const top = target.scrollTop;
      if (!left && !top) return;
      target.scrollLeft = 0;
      target.scrollTop = 0;
      setPan((pan) => ({ x: pan.x - left, y: pan.y - top }));
    };
    document.addEventListener("scroll", handleScroll, true);
    return () => document.removeEventListener("scroll", handleScroll, true);
  }, [canvasRef, setPan]);
}
