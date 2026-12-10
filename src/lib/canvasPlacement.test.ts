import { describe, expect, it } from "vitest";
import { buildFirstNodeVerticalPosition } from "@/lib/canvasPlacement";

describe("buildFirstNodeVerticalPosition", () => {
  it("centers the first node vertically on the visible surface", () => {
    expect(
      buildFirstNodeVerticalPosition({
        surfaceHeight: 900,
        nodeHeight: 540,
      })
    ).toEqual({
      x: 360,
      y: 180,
    });
  });
});
