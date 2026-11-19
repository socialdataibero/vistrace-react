import { describe, expect, it } from "vitest";
import {
  clampZoom,
  computeVisibleArea,
  fitViewportToContent,
  panToReveal,
  VISIBLE_AREA_INSETS,
  visibleAreaCenter,
  mergeBounds,
  nextZoomStep,
  prevZoomStep,
  ZOOM_MAX,
  ZOOM_MIN,
  zoomViewportAtCenter,
  zoomViewportTo,
} from "./canvasZoom";
import { screenToCanvasPoint } from "./canvasViewport";

describe("canvasZoom", () => {
  it("keeps the anchor point over the same canvas point", () => {
    const viewport = { pan: { x: 40, y: -20 }, zoom: 0.8 };
    const anchor = { x: 300, y: 200 };
    const before = screenToCanvasPoint(viewport, anchor);
    const next = zoomViewportTo(viewport, anchor, 1.5);
    const after = screenToCanvasPoint(next, anchor);
    expect(next.zoom).toBe(1.5);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it("zooms around the centre of the visible canvas", () => {
    const viewport = { pan: { x: 0, y: 0 }, zoom: 1 };
    const surface = { width: 1000, height: 600 };
    const centre = { x: 500, y: 300 };
    const before = screenToCanvasPoint(viewport, centre);
    const next = zoomViewportAtCenter(viewport, surface, 2);
    const after = screenToCanvasPoint(next, centre);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
    expect(next.pan).toEqual({ x: -500, y: -300 });
  });

  it("clamps to the allowed range", () => {
    expect(clampZoom(10)).toBe(ZOOM_MAX);
    expect(clampZoom(0.01)).toBe(ZOOM_MIN);
    expect(clampZoom(Number.NaN)).toBe(1);
    expect(zoomViewportTo({ pan: { x: 0, y: 0 }, zoom: 1 }, { x: 0, y: 0 }, 99).zoom).toBe(ZOOM_MAX);
  });

  it("steps up and down through the levels", () => {
    expect(nextZoomStep(1)).toBe(1.25);
    expect(prevZoomStep(1)).toBe(0.9);
    expect(nextZoomStep(1.1)).toBe(1.25);
    expect(prevZoomStep(1.1)).toBe(1);
    expect(nextZoomStep(ZOOM_MAX)).toBe(ZOOM_MAX);
    expect(prevZoomStep(ZOOM_MIN)).toBe(ZOOM_MIN);
  });

  it("merges bounds and fits them in the canvas", () => {
    const merged = mergeBounds([
      { minX: 0, minY: 0, maxX: 100, maxY: 100 },
      null,
      { minX: 300, minY: -50, maxX: 400, maxY: 50 },
    ]);
    expect(merged).toEqual({ minX: 0, minY: -50, maxX: 400, maxY: 100 });

    const viewport = fitViewportToContent({ width: 1000, height: 800 }, [merged], 80);
    expect(viewport).not.toBeNull();
    // The centre of the content lands at the centre of the canvas.
    const centre = screenToCanvasPoint(viewport!, { x: 500, y: 400 });
    expect(centre.x).toBeCloseTo(200);
    expect(centre.y).toBeCloseTo(25);
  });

  it("returns null when there is nothing to fit", () => {
    expect(fitViewportToContent({ width: 1000, height: 800 }, [])).toBeNull();
    expect(fitViewportToContent({ width: 0, height: 0 }, [{ minX: 0, minY: 0, maxX: 1, maxY: 1 }])).toBeNull();
  });

  it("computes the visible area without the docked sidebar, the bottom bar and the top cluster", () => {
    const area = computeVisibleArea({ width: 1440, height: 900 }, 284);
    expect(area).toEqual({
      left: 284,
      top: VISIBLE_AREA_INSETS.top,
      width: 1440 - 284 - VISIBLE_AREA_INSETS.right,
      height: 900 - VISIBLE_AREA_INSETS.top - VISIBLE_AREA_INSETS.bottom,
    });
    expect(computeVisibleArea({ width: 1440, height: 900 }, 0).left).toBe(0);
    // Too small for the insets: the whole canvas.
    expect(computeVisibleArea({ width: 300, height: 200 }, 284)).toEqual({ left: 0, top: 0, width: 300, height: 200 });
  });

  it("fits the content inside the visible area, never under the sidebar or the bottom bar", () => {
    const area = computeVisibleArea({ width: 1440, height: 900 }, 284);
    const bounds = { minX: 0, minY: 0, maxX: 2000, maxY: 600 };
    const viewport = fitViewportToContent(area, [bounds])!;
    const left = bounds.minX * viewport.zoom + viewport.pan.x;
    const right = bounds.maxX * viewport.zoom + viewport.pan.x;
    const top = bounds.minY * viewport.zoom + viewport.pan.y;
    const bottom = bounds.maxY * viewport.zoom + viewport.pan.y;
    expect(left).toBeGreaterThanOrEqual(area.left);
    expect(right).toBeLessThanOrEqual(area.left + area.width);
    expect(top).toBeGreaterThanOrEqual(area.top);
    expect(bottom).toBeLessThanOrEqual(area.top + area.height);
  });

  it("zooms around the centre of the visible area", () => {
    const area = { left: 284, top: 72, width: 1144, height: 732 };
    const centre = visibleAreaCenter(area);
    const viewport = { pan: { x: 10, y: 20 }, zoom: 1 };
    const before = screenToCanvasPoint(viewport, centre);
    const after = screenToCanvasPoint(zoomViewportAtCenter(viewport, area, 2), centre);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it("pans just enough to reveal a rectangle outside the visible area", () => {
    const area = { left: 284, top: 72, width: 1144, height: 732 };
    const pan = { x: 0, y: 0 };
    expect(panToReveal(pan, { left: 400, top: 200, width: 300, height: 200 }, area)).toBeNull();
    // Under the sidebar: moves right so the step starts at the margin.
    expect(panToReveal(pan, { left: 100, top: 200, width: 300, height: 200 }, area)).toEqual({ x: 284 + 24 - 100, y: 0 });
    // Under the bottom bar: moves up.
    expect(panToReveal(pan, { left: 400, top: 700, width: 300, height: 200 }, area)).toEqual({ x: 0, y: 72 + 732 - 24 - 900 });
  });

  it("does nothing for a rectangle that is already inside the area, even close to its edge", () => {
    const area = { left: 284, top: 72, width: 1144, height: 732 };
    expect(panToReveal({ x: 5, y: 5 }, { left: 290, top: 780, width: 80, height: 24 }, area)).toBeNull();
  });

  it("never aligns a rectangle larger than the area to its top-left when it already covers the area", () => {
    const area = { left: 0, top: 72, width: 1000, height: 500 };
    // 1200px tall, top at -400: covers the whole visible height.
    expect(panToReveal({ x: 0, y: 0 }, { left: 100, top: -400, width: 300, height: 1200 }, area)).toBeNull();
    // Entirely below the area: its top edge comes to the area's top.
    expect(panToReveal({ x: 0, y: 0 }, { left: 100, top: 900, width: 300, height: 1200 }, area)).toEqual({ x: 0, y: 72 - 900 });
    // Bottom edge inside the area, top cut off: its bottom edge goes to the area's bottom.
    expect(panToReveal({ x: 0, y: 0 }, { left: 100, top: -800, width: 300, height: 1200 }, area)).toEqual({ x: 0, y: 572 - 400 });
  });

  it("brings in flush with the edge a rectangle that fits only without the margin", () => {
    const area = { left: 0, top: 0, width: 1000, height: 500 };
    expect(panToReveal({ x: 0, y: 0 }, { left: 0, top: 30, width: 300, height: 480 }, area)).toEqual({ x: 0, y: 500 - 510 });
  });
});
