import { describe, expect, it } from "vitest";
import { contrastRatio, hexToRgb, relativeLuminance } from "./colorContrast";

describe("colorContrast", () => {
  it("parses 3- and 6-digit hex colors", () => {
    expect(hexToRgb("#fff")).toEqual({ r: 255, g: 255, b: 255 });
    expect(hexToRgb("0f766e")).toEqual({ r: 15, g: 118, b: 110 });
    expect(() => hexToRgb("teal")).toThrow();
  });

  it("computes relative luminance at the extremes", () => {
    expect(relativeLuminance("#000000")).toBe(0);
    expect(relativeLuminance("#ffffff")).toBe(1);
  });

  it("computes WCAG contrast ratios regardless of argument order", () => {
    expect(contrastRatio("#000", "#fff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#fff", "#fff")).toBe(1);
    expect(contrastRatio("#14b8a6", "#ffffff")).toBeCloseTo(2.49, 2);
    expect(contrastRatio("#ffffff", "#0f766e")).toBeCloseTo(contrastRatio("#0f766e", "#ffffff"), 10);
  });
});
