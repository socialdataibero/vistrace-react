import { RefObject, useEffect, useState } from "react";

// Counts header cells that sit fully or partly past the right edge of a horizontal scroller,
// so a narrow preview can say how many columns are off to the side.
export function useHiddenColumnCount(scrollerRef: RefObject<HTMLElement | null>, columnKey: string): number {
  const [hidden, setHidden] = useState(0);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const measure = () => {
      const visibleRight = scroller.scrollLeft + scroller.clientWidth + 1;
      const headers = Array.from(scroller.querySelectorAll<HTMLElement>("thead th"));
      setHidden(headers.filter((th) => th.offsetLeft + th.offsetWidth > visibleRight).length);
    };
    measure();
    scroller.addEventListener("scroll", measure, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(scroller);
    return () => {
      scroller.removeEventListener("scroll", measure);
      observer?.disconnect();
    };
  }, [scrollerRef, columnKey]);

  return hidden;
}
