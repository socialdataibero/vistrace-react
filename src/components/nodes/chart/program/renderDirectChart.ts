import type * as PlotModule from "@observablehq/plot";
import type { ColumnInfo } from "@/types/nodes";
import {
  capturePlotWarnings,
  describePlotWarnings,
  stripPlotWarningGlyph,
  type ChartWarning,
  type PlotColumnTypes,
  type PlotScaleColumns,
} from "@/lib/chartWarnings";
import { normalizeSvgImageHref } from "../chartUtils";
import type { ChartProgram } from "./ast";
import { runChartProgram } from "./interpret";

/**
 * The page path of a direct chart: the same program the «Código» tab prints is run here.
 * It throws what the program throws (ChartSetupError and others), as the builders did.
 */
export function renderDirectChart(args: {
  Plot: typeof PlotModule;
  program: ChartProgram;
  /** `prepareRows(rows, columns)`. */
  datos: Record<string, unknown>[];
  columns: ColumnInfo[];
  plotSize: { width: number; height: number };
  scaleColumns: PlotScaleColumns;
}): { markup: string; rawWarnings: string[]; warnings: ChartWarning[] } {
  const { Plot, program, datos, columns, plotSize, scaleColumns } = args;
  const { value: element, warnings: rawWarnings } = capturePlotWarnings(() =>
    runChartProgram(program, { Plot, datos, width: plotSize.width, height: plotSize.height }),
  );
  const markup = stripPlotWarningGlyph(normalizeSvgImageHref(element.outerHTML));
  element.remove();
  const columnTypes: PlotColumnTypes = Object.fromEntries(columns.map((column) => [column.name, column.type]));
  return { markup, rawWarnings, warnings: describePlotWarnings(rawWarnings, scaleColumns, columnTypes) };
}
