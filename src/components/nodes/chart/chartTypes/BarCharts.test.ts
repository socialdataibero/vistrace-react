import * as Plot from "@observablehq/plot";
import { describe, expect, it } from "vitest";
import { getMarginBottomForLabels } from "@/lib/chartBarUtils";
import { buildWaffleChart, buildWaterfallChart, type ChartContext } from "./BarCharts";

const LONG = ["Solicitudes recibidas", "Solicitudes revisadas", "Solicitudes aprobadas", "Solicitudes cerradas"];

function contextOf(rows: Record<string, unknown>[]): ChartContext {
  return { Plot, data: rows, marks: [], plotOptions: {}, plotSize: { width: 400, height: 220 }, xColumn: "etapa", yColumn: "total" };
}

describe("the names on the x axis of the waffle and the waterfall", () => {
  const rows = LONG.map((etapa, i) => ({ etapa, total: 10 * (i + 1) }));

  it("turn when the long names of a few categories do not fit side by side (waffle)", () => {
    const ctx = contextOf(rows);
    buildWaffleChart(ctx);
    expect(ctx.plotOptions.x).toEqual({ tickRotate: -45 });
  });

  it("turn when the long names of a few categories do not fit side by side (waterfall)", () => {
    const ctx = contextOf(rows);
    buildWaterfallChart(ctx);
    expect(ctx.plotOptions.x).toEqual({ tickRotate: -45 });
  });

  it("stay flat when the names are short", () => {
    const short = ["A", "B", "C"].map((etapa) => ({ etapa, total: 5 }));
    const waffle = contextOf(short);
    buildWaffleChart(waffle);
    expect(waffle.plotOptions.x).toEqual({ tickRotate: 0 });
    const waterfall = contextOf(short);
    buildWaterfallChart(waterfall);
    expect(waterfall.plotOptions.x).toEqual({ tickRotate: 0 });
  });

  it("leave room under the axis for the names they turned, as ChartNode reckons the bottom margin from the turn", () => {
    const ctx = contextOf(rows);
    buildWaffleChart(ctx);
    const turn = (ctx.plotOptions.x as { tickRotate: number }).tickRotate;
    const labels = rows.map((row) => row.etapa);
    expect(getMarginBottomForLabels(labels, turn, ctx.plotSize.height)).toBeGreaterThan(getMarginBottomForLabels(labels, 0, ctx.plotSize.height));
  });
});
