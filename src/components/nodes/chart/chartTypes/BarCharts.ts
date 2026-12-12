import type * as PlotModule from "@observablehq/plot";
import {
  BASE_CHART_COLOR,
  getCompactSwatchLegendOptions,
  getReducerForColumnName,
  aggregateCategoryValues,
  getWaffleUnit,
  buildWaterfallData,
} from "../chartUtils";
import { chartTheme } from "../chartTheme";
import { getXTickRotationForLabels } from "@/lib/chartBarUtils";

export type ChartContext = {
  Plot: typeof PlotModule;
  data: Record<string, unknown>[];
  marks: PlotModule.Markish[];
  plotOptions: Record<string, unknown>;
  plotSize: { width: number; height: number };
  xColumn?: string;
  yColumn?: string;
  colorColumn?: string;
  facetColumn?: string;
};

export type ChartResult = {
  showColorLegend: boolean;
  legendOptions: Record<string, unknown> | null;
  showGrid: boolean;
};

export function buildWaffleChart(ctx: ChartContext): ChartResult {
  const { Plot, data, marks, plotOptions, plotSize, xColumn, yColumn, colorColumn } = ctx;
  let showColorLegend = false;
  let legendOptions: Record<string, unknown> | null = null;

  if (xColumn && yColumn) {
    showColorLegend = Boolean(colorColumn);
    if (colorColumn) legendOptions = getCompactSwatchLegendOptions(plotSize.width);
    plotOptions.x = { tickRotate: getXTickRotationForLabels(data.map((row) => String(row[xColumn])), plotSize.width) };
    const reducer = getReducerForColumnName(yColumn);
    const waffleData = aggregateCategoryValues(data, xColumn, yColumn, reducer, colorColumn);
    const unit = getWaffleUnit(waffleData.map((e) => e.value), yColumn);
    marks.push(Plot.waffleY(waffleData, { x: "category", y: "value", fill: colorColumn ? "group" : BASE_CHART_COLOR, unit } as Record<string, unknown>));
  }

  return { showColorLegend, legendOptions, showGrid: false };
}

export function buildWaterfallChart(ctx: ChartContext): ChartResult {
  const { Plot, data, marks, plotOptions, plotSize, xColumn, yColumn, colorColumn } = ctx;
  let showColorLegend = false;
  let legendOptions: Record<string, unknown> | null = null;

  if (xColumn && yColumn) {
    const waterfallData = buildWaterfallData(data, xColumn, yColumn, colorColumn);
    if (waterfallData.length > 0) {
      showColorLegend = Boolean(colorColumn);
      if (colorColumn) legendOptions = getCompactSwatchLegendOptions(plotSize.width);
      plotOptions.x = { tickRotate: getXTickRotationForLabels(waterfallData.map((row) => String(row.step)), plotSize.width) };
      marks.push(Plot.barY(waterfallData, {
        x: "step", y1: "start", y2: "end",
        fill: colorColumn ? "fill" : (row: { change: number }) => row.change >= 0 ? chartTheme.colors.waterfallIncrease : chartTheme.colors.waterfallDecrease,
      } as Record<string, unknown>));
      marks.push(Plot.text(waterfallData, {
        x: "step",
        y: (row: { start: number; end: number }) => Math.max(row.start, row.end),
        text: "label", dy: -8, fontWeight: "bold", fontSize: chartTheme.fontSize.mark,
      } as Record<string, unknown>));
      marks.push(Plot.ruleY([0]));
    }
  }

  return { showColorLegend, legendOptions, showGrid: true };
}
