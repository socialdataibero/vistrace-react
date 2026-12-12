import { describe, expect, it } from "vitest";
import { KEYBOARD_RESIZE_STEP, resizeNodeBy } from "./canvasResize";

describe("resizeNodeBy (keyboard resize)", () => {
  const limits = { minWidth: 260, minHeight: 315 };

  it("moves one side by the delta and leaves the other as it is", () => {
    expect(KEYBOARD_RESIZE_STEP).toBe(20);
    expect(resizeNodeBy({ size: { width: 320, height: 400 }, dWidth: 20, dHeight: 0, ...limits })).toEqual({ width: 340, height: 400 });
    expect(resizeNodeBy({ size: { width: 320, height: 400 }, dWidth: 0, dHeight: -20, ...limits })).toEqual({ width: 320, height: 380 });
  });

  it("never goes under the minimum and has no maximum", () => {
    expect(resizeNodeBy({ size: { width: 270, height: 320 }, dWidth: -20, dHeight: 0, ...limits })).toEqual({ width: 260, height: 320 });
    expect(resizeNodeBy({ size: { width: 320, height: 120 }, dWidth: 20, dHeight: 0, ...limits })).toEqual({ width: 340, height: 315 });
    expect(resizeNodeBy({ size: { width: 9000, height: 9000 }, dWidth: 20, dHeight: 0, ...limits })).toEqual({ width: 9020, height: 9000 });
  });

  it("returns whole numbers", () => {
    expect(resizeNodeBy({ size: { width: 320.4, height: 400.6 }, dWidth: 20, dHeight: 0, ...limits })).toEqual({ width: 340, height: 401 });
  });
});
