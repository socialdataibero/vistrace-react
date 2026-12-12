import * as Plot from "@observablehq/plot";
import { describe, expect, it } from "vitest";
import { shouldShowInlineCategoricalLegend } from "@/lib/chartBarUtils";
import { MAX_INLINE_CATEGORICAL_LEGEND_ITEMS } from "../chartUtils";
import { buildTreemap } from "./SpecialCharts";
import type { ChartContext } from "./BarCharts";

const rowsOf = (groups: number): Record<string, unknown>[] =>
  Array.from({ length: groups * 2 }, (_, i) => ({ rubro: `r${i}`, total: 10 + i, grupo: `g${i % groups}` }));

const contextOf = (rows: Record<string, unknown>[]): ChartContext => ({
  Plot, data: rows, marks: [], plotOptions: {}, plotSize: { width: 500, height: 300 }, xColumn: "rubro", yColumn: "total", colorColumn: "grupo",
});

/** P-47: the treemap asks for its legend; the page drops it, by design, for more than the inline limit of text groups. */
describe("the legend of the treemap with «Grupo» chosen", () => {
  it("is asked for by the builder", async () => {
    const result = await buildTreemap(contextOf(rowsOf(10)));
    expect(result.showColorLegend).toBe(true);
  });

  it("is kept up to the inline limit of groups and dropped above it", () => {
    const groupValues = (n: number) => rowsOf(n).map((row) => row.grupo);
    expect(shouldShowInlineCategoricalLegend(groupValues(MAX_INLINE_CATEGORICAL_LEGEND_ITEMS), MAX_INLINE_CATEGORICAL_LEGEND_ITEMS)).toBe(true);
    expect(shouldShowInlineCategoricalLegend(groupValues(MAX_INLINE_CATEGORICAL_LEGEND_ITEMS + 1), MAX_INLINE_CATEGORICAL_LEGEND_ITEMS)).toBe(false);
  });
});
