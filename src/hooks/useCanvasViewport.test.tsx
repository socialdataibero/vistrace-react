import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useCanvasViewport } from "./useCanvasViewport";

it.each([390, 430, 1440])("frames guest nodes once at %i px", (width) => {
  const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockReturnValue(new DOMRect(0, 0, width, 844));
  const getSelectionBounds = vi.fn((ids: string[]) => ids.length > 0
    ? { minX: 900, minY: 500, maxX: 2150, maxY: 940 }
    : null);

  function Canvas({ guestNodeIds }: { guestNodeIds: string[] }) {
    const { canvasRef, pan, zoom, handleWheel } = useCanvasViewport({
      currentPageId: "page",
      guestNodeIds,
      visibleFrames: [],
      activePresentationFrame: null,
      activeLinkedNodeIds: [],
      presentationMode: true,
      getSelectionBounds,
      setSelectedFrameId: vi.fn(),
      setNodeSelection: vi.fn(),
    });

    return (
      <div ref={canvasRef} onWheel={handleWheel}>
        <output>{JSON.stringify({ pan, zoom })}</output>
      </div>
    );
  }

  try {
    const { rerender } = render(<Canvas guestNodeIds={[]} />);
    const readViewport = () => JSON.parse(screen.getByRole("status").textContent!);
    expect(readViewport().zoom).toBe(1);

    rerender(<Canvas guestNodeIds={["source", "sql", "chart"]} />);
    const { pan, zoom } = readViewport();
    expect(getSelectionBounds).toHaveBeenCalledWith(["source", "sql", "chart"]);
    expect(pan.x + 900 * zoom).toBeGreaterThanOrEqual(15.99);
    expect(pan.x + 2150 * zoom).toBeLessThanOrEqual(width - 15.99);

    fireEvent.wheel(screen.getByRole("status").parentElement!, { deltaX: 30 });
    rerender(<Canvas guestNodeIds={["source", "sql", "chart"]} />);
    expect(readViewport().pan.x).toBeCloseTo(pan.x - 30);
  } finally {
    rect.mockRestore();
  }
});
