import { describe, expect, it } from "vitest";
import { pinchViewport, screenToCanvasPoint } from "./canvasViewport";
import { isTouchPointer } from "./touchPointer";

describe("pinchViewport", () => {
  const start = { pan: { x: 40, y: -20 }, zoom: 1 };

  it("doubles the zoom when the fingers move twice as far apart", () => {
    const next = pinchViewport(start, [{ x: 100, y: 100 }, { x: 200, y: 100 }], [{ x: 50, y: 100 }, { x: 250, y: 100 }]);
    expect(next.zoom).toBeCloseTo(2);
  });

  it("keeps the canvas point under the midpoint while the fingers move", () => {
    const startPoints = [{ x: 100, y: 300 }, { x: 160, y: 380 }] as const;
    const points = [{ x: 180, y: 250 }, { x: 300, y: 410 }] as const;
    const anchor = screenToCanvasPoint(start, { x: 130, y: 340 });
    const next = pinchViewport(start, [...startPoints], [...points]);
    const underMidpoint = screenToCanvasPoint(next, { x: 240, y: 330 });
    expect(underMidpoint.x).toBeCloseTo(anchor.x);
    expect(underMidpoint.y).toBeCloseTo(anchor.y);
  });

  it("clamps the zoom to the interactive range", () => {
    const far = pinchViewport(start, [{ x: 0, y: 0 }, { x: 10, y: 0 }], [{ x: 0, y: 0 }, { x: 1000, y: 0 }]);
    const near = pinchViewport(start, [{ x: 0, y: 0 }, { x: 1000, y: 0 }], [{ x: 0, y: 0 }, { x: 1, y: 0 }]);
    expect(far.zoom).toBe(3);
    expect(near.zoom).toBe(0.15);
  });
});

describe("isTouchPointer", () => {
  it("accepts touch and pen but not the mouse", () => {
    expect(isTouchPointer({ pointerType: "touch" })).toBe(true);
    expect(isTouchPointer({ pointerType: "pen" })).toBe(true);
    expect(isTouchPointer({ pointerType: "mouse" })).toBe(false);
    expect(isTouchPointer({})).toBe(false);
  });
});
