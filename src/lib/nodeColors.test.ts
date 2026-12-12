import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/colorContrast";
import {
  DEFAULT_NODE_HEADER_COLOR,
  NODE_HEADER_COLORS,
  NODE_HEADER_COLORS_MONO,
  getNodeHeaderColor,
} from "./nodeColors";

describe("getNodeHeaderColor", () => {
  it("returns the step variable with today's colour as fallback", () => {
    expect(getNodeHeaderColor("from")).toBe("var(--vt-step-from, #1e3a5f)");
    expect(getNodeHeaderColor("chart")).toBe("var(--vt-step-chart, #0f766e)");
  });

  it("uses the default variable for an unknown type", () => {
    expect(getNodeHeaderColor("unknown")).toBe(`var(--vt-step-default, ${DEFAULT_NODE_HEADER_COLOR})`);
  });

  it("keeps today's hex of every type as the fallback, so the theme off paints the same colour", () => {
    expect(NODE_HEADER_COLORS).toEqual({
      from: "#1e3a5f",
      sql: "#5b21b6",
      chart: "#0f766e",
      join: "#b45309",
      group: "#be185d",
      table: "#1d4ed8",
      distinct: "#0e7490",
      javascript: "#c2410c",
      controls: "#0369a1",
    });
    for (const [type, hex] of Object.entries(NODE_HEADER_COLORS)) {
      expect(getNodeHeaderColor(type)).toBe(`var(--vt-step-${type}, ${hex})`);
    }
    expect(DEFAULT_NODE_HEADER_COLOR).toBe("#374151");
  });
});

describe("NODE_HEADER_COLORS_MONO", () => {
  it("has one value per step type", () => {
    expect(Object.keys(NODE_HEADER_COLORS_MONO).sort()).toEqual(Object.keys(NODE_HEADER_COLORS).sort());
  });

  it.each(Object.entries(NODE_HEADER_COLORS_MONO))("%s keeps white text readable (≥ 4.5:1)", (_type, hex) => {
    expect(contrastRatio("#ffffff", hex)).toBeGreaterThanOrEqual(4.5);
  });
});
