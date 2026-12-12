import type * as PlotModule from "@observablehq/plot";
import type { ChartCatalogEntry, ChartFieldKey, ChartFieldRequirement } from "@/lib/chartCatalog";
import type { ChartConfig, ChartType, ColumnInfo } from "@/types/nodes";
import { t, tp } from "@/i18n";
import { contrastRatio } from "@/lib/colorContrast";
import { chartTheme } from "./chartTheme";

export function getFieldLabel(
  field: ChartFieldKey,
  entry: ChartCatalogEntry | null,
  chartType: ChartType | undefined
): string {
  const id = entry?.id;
  switch (field) {
    case "x":
      if (id === "world-choropleth" || id === "spike-map" || id === "dot-map") return t("charts.fields.featureLabel");
      if (id === "grid-cartogram") return t("charts.fields.gridX");
      if (id === "arc-map") return t("charts.fields.originLon");
      if (id === "sankey-diagram") return t("charts.fields.source");
      if (id === "waterfall-chart") return t("charts.fields.step");
      if (id === "treemap") return t("charts.fields.item");
      if (id === "link-chart") return t("charts.fields.startX");
      if (id === "line-chart" || id === "multi-series-line" || id === "area-chart" || id === "temporal-histogram") return t("charts.fields.time");
      if (id === "vertical-bar" || id === "dot-comparison" || id === "box-plot" || id === "waffle-chart" || id === "stacked-bar") return t("charts.fields.category");
      if (id === "barcode-strip-plot" || id === "beeswarm" || id === "histogram" || id === "faceted-dodge" || id === "horizontal-bar") return t("charts.fields.value");
      if (id === "grouped-bar") return t("charts.fields.series");
      return chartType === "histogram" ? t("charts.fields.value") : t("charts.fields.x");
    case "y":
      if (id === "world-choropleth") return t("charts.fields.value");
      if (id === "arc-map") return t("charts.fields.originLat");
      if (id === "sankey-diagram") return t("charts.fields.target");
      if (id === "waterfall-chart") return t("charts.fields.change");
      if (id === "treemap" || id === "waffle-chart" || id === "stacked-bar" || id === "grouped-bar" || id === "vertical-bar" || id === "dot-comparison" || id === "box-plot" || id === "line-chart" || id === "multi-series-line" || id === "area-chart") return t("charts.fields.value");
      if (id === "heatmap") return t("charts.fields.row");
      if (id === "grid-cartogram") return t("charts.fields.gridY");
      if (id === "link-chart") return t("charts.fields.startY");
      if (id === "barcode-strip-plot" || id === "horizontal-bar") return t("charts.fields.category");
      return t("charts.fields.y");
    case "x2":
      if (id === "arc-map") return t("charts.fields.destLon");
      if (id === "link-chart") return t("charts.fields.endX");
      return t("charts.fields.x2");
    case "y2":
      if (id === "arc-map") return t("charts.fields.destLat");
      if (id === "link-chart") return t("charts.fields.endY");
      return t("charts.fields.y2");
    case "color":
      if (id === "dot-map" || id === "spike-map" || id === "sankey-diagram" || id === "treemap" || id === "barcode-strip-plot") return t("charts.fields.group");
      if (id === "stacked-bar") return t("charts.fields.segment");
      if (id === "grid-cartogram" || id === "heatmap") return t("charts.fields.value");
      if (id === "grouped-bar" || id === "multi-series-line") return t("charts.fields.series");
      return t("charts.fields.color");
    case "size":
      if (id === "dot-map") return t("charts.fields.magnitude");
      if (id === "sankey-diagram") return t("charts.fields.value");
      return t("charts.fields.size");
    case "length":
      if (id === "arc-map") return t("charts.fields.weight");
      if (id === "spike-map") return t("charts.fields.magnitude");
      return t("charts.fields.length");
    case "label":
      return t("charts.fields.label");
    case "facet":
      if (id === "grouped-bar" || id === "faceted-dodge") return t("charts.fields.group");
      return t("charts.fields.facet");
  }
}

export const BASE_CHART_COLOR: string = chartTheme.colors.base;
export const ALL_CHART_FIELDS: ChartFieldKey[] = ["x", "y", "x2", "y2", "color", "size", "length", "label", "facet"];
export const MAX_INLINE_CATEGORICAL_LEGEND_ITEMS = 8;


export function getBarYMarkOptions(xColumn: string, yColumn: string, fill: string) {
  return { x: xColumn, y: yColumn, fill };
}

export function getBarXMarkOptions(yColumn: string, xColumn: string, fill: string) {
  return { y: yColumn, x: xColumn, fill };
}

export function getCompactSwatchLegendOptions(..._args: unknown[]) {
  return { legend: true };
}

export function getQuantitativeLegendOptions(label: string, values: unknown[] = []) {
  const tickSample = formatAxisTickValue(0, label, values);
  return {
    legend: true,
    label,
    ...(tickSample === undefined
      ? {}
      : { tickFormat: (value: number) => formatAxisTickValue(value, label, values) ?? value }),
  };
}

export function isPercentageLikeColumnName(name?: string | null) {
  return Boolean(name && /pct|percent|percentage|porcentaje|tasa|rate|ratio/i.test(name));
}

export function isAverageLikeColumnName(name?: string | null) {
  return Boolean(name && /price|cost|rate|ratio|score|avg|mean|margin|pct|percent|percentage|porcentaje/i.test(name));
}

export function getReducerForColumnName(name?: string | null) {
  return isAverageLikeColumnName(name) ? "mean" : "sum";
}

export function getAxisLabel(
  field: "x" | "y",
  entry: ChartCatalogEntry | null,
  chartType: ChartType | undefined,
  column?: string,
  counterpartColumn?: string
) {
  if (!column) return undefined;
  if (counterpartColumn && counterpartColumn === column) return column;
  if (entry?.id === "grouped-bar" && field === "x") return getFieldLabel("color", entry, chartType);
  return column;
}

export function mergeAxisOptions(existing: unknown, label?: string) {
  if (
    existing &&
    typeof existing === "object" &&
    "axis" in (existing as Record<string, unknown>) &&
    (existing as Record<string, unknown>).axis === null
  ) {
    return existing;
  }
  if (!label) return existing;
  return {
    ...(existing && typeof existing === "object" ? (existing as Record<string, unknown>) : {}),
    label,
  };
}

/** A column of calendar years (name «year»/«año»/«anio» and whole numbers from 1000 to 2999): its ticks are written whole, never as «2K». */
export function isYearAxis(columnName: string | undefined, values: unknown[]): boolean {
  if (!columnName || !/(^|[\s_-])(year|a\u00f1os?|anios?|yr)($|[\s_-])/i.test(columnName)) return false;
  let seen = false;
  for (const entry of values) {
    if (entry === null || entry === undefined || entry === "") continue;
    const n = typeof entry === "number" ? entry : Number(entry);
    if (!Number.isInteger(n) || n < 1000 || n > 2999) return false;
    seen = true;
  }
  return seen;
}

export function formatAxisTickValue(value: number, columnName?: string, values: unknown[] = []) {
  const numericValues = values
    .map((entry) => (typeof entry === "number" ? entry : Number(entry)))
    .filter((entry) => Number.isFinite(entry));
  const maxAbs =
    numericValues.length > 0
      ? Math.max(...numericValues.map((entry) => Math.abs(entry)))
      : Math.abs(value);

  if (isPercentageLikeColumnName(columnName)) {
    const usesUnitScale = maxAbs <= 1;
    const normalizedValue = usesUnitScale ? value * 100 : value;
    return `${new Intl.NumberFormat("en-US", {
      maximumFractionDigits: Math.abs(normalizedValue) >= 10 ? 0 : 1,
    }).format(normalizedValue)}%`;
  }

  if (isYearAxis(columnName, values)) return new Intl.NumberFormat("en-US", { useGrouping: false }).format(value);

  if (maxAbs >= 1000) {
    return new Intl.NumberFormat("en-US", {
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(value);
  }

  return undefined;
}

function isDateValue(value: unknown): value is Date {
  return value instanceof Date && !Number.isNaN(value.getTime());
}

/** Opciones de `Intl.DateTimeFormat` (sin la zona horaria) que usa `buildDateTickFormat`; undefined si no hay fechas válidas. */
export function dateTickFormatOptions(values: unknown[]): Intl.DateTimeFormatOptions | undefined {
  let min = Infinity;
  let max = -Infinity;
  let hasTimeOfDay = false;
  for (const value of values) {
    if (!isDateValue(value)) continue;
    const time = value.getTime();
    if (time % 86_400_000 !== 0) hasTimeOfDay = true;
    if (time < min) min = time;
    if (time > max) max = time;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return undefined;
  const spanDays = (max - min) / 86_400_000;
  return spanDays >= 6 * 365 ? { year: "numeric" }
    : spanDays >= 60 ? { month: "short", year: "numeric" }
    : spanDays >= 2 ? { day: "numeric", month: "short" }
    : hasTimeOfDay ? { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }
    : { day: "numeric", month: "short" };
}

/** Etiqueta de marca de fecha en es-MX; el formato depende de cuánto tiempo abarcan los datos. */
export function buildDateTickFormat(values: unknown[]): ((value: Date) => string) | undefined {
  const options = dateTickFormatOptions(values);
  if (!options) return undefined;
  const formatter = new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", ...options });
  return (value: Date) => formatter.format(value);
}

export function mergeAxisDisplayOptions(
  existing: unknown,
  label: string | undefined,
  columnName?: string,
  values: unknown[] = []
) {
  const merged = mergeAxisOptions(existing, label);
  if (!columnName || !merged || typeof merged !== "object") return merged;
  if ((merged as Record<string, unknown>).percent === true) return merged;

  // Number(date) is a finite epoch value: without this guard a date axis would get the compact number format ("1.6T").
  if (values.some((value) => value instanceof Date)) {
    if ((merged as Record<string, unknown>).tickFormat !== undefined) return merged;
    const tickFormat = buildDateTickFormat(values);
    return tickFormat ? { ...(merged as Record<string, unknown>), tickFormat } : merged;
  }

  const tickSample = formatAxisTickValue(0, columnName, values);
  if (tickSample === undefined) return merged;

  return {
    ...(merged as Record<string, unknown>),
    tickFormat: (value: number) => formatAxisTickValue(value, columnName, values) ?? value,
  };
}

// ── Fechas guardadas como texto ──────────────────────────────────────────────

const ISO_DATE_RE =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}(?::?\d{2})?)?)?$/;

/** Convierte una fecha ISO ("2020-01-01", "2020-01-01T00:00:00.000Z", "2020-01-01 10:30:00") en Date; si no es inequívoca, devuelve null. */
export function parseIsoDateValue(value: unknown): Date | null {
  if (typeof value !== "string") return null;
  const match = ISO_DATE_RE.exec(value.trim());
  if (!match) return null;
  const [, year, month, day, hour, minute, second, fraction, zone] = match;
  const monthNumber = Number(month);
  const dayNumber = Number(day);
  if (monthNumber < 1 || monthNumber > 12 || dayNumber < 1 || dayNumber > 31) return null;
  if (hour !== undefined && (Number(hour) > 23 || Number(minute) > 59 || Number(second ?? 0) > 59)) return null;

  let offset = "Z";
  if (zone && zone !== "Z") {
    const digits = zone.slice(1).replace(":", "");
    offset = `${zone[0]}${digits.slice(0, 2)}:${digits.slice(2) || "00"}`;
  }
  const time = hour === undefined ? "00:00:00" : `${hour}:${minute}:${second ?? "00"}`;
  const millis = (fraction ?? "").slice(0, 3).padEnd(3, "0");
  const parsed = new Date(`${year}-${month}-${day}T${time}.${millis}${offset}`);
  if (Number.isNaN(parsed.getTime())) return null;
  // Rejects calendar overflows such as 2020-02-31, which Date would silently roll over.
  // The check uses the written calendar date, so it also holds when a time-zone offset is present.
  const calendar = new Date(Date.UTC(Number(year), monthNumber - 1, dayNumber));
  if (calendar.getUTCMonth() + 1 !== monthNumber || calendar.getUTCDate() !== dayNumber) return null;
  return parsed;
}

/**
 * Convierte a Date las columnas `fields` cuyos valores son TODOS fechas ISO (o nulos). Si ninguna columna
 * necesita convertirse devuelve el mismo arreglo (misma referencia); si no, copia solo las filas que cambian.
 */
export function coerceTemporalColumns(
  rows: Record<string, unknown>[],
  columns: ColumnInfo[],
  fields: (string | undefined)[]
): Record<string, unknown>[] {
  const targets = Array.from(new Set(fields.filter((field): field is string => Boolean(field)))).filter((field) => {
    const info = columns.find((column) => column.name === field);
    if (info && isNumericType(info.type)) return false;
    let found = false;
    for (const row of rows) {
      const value = row[field];
      if (value === null || value === undefined) continue;
      if (parseIsoDateValue(value) === null) return false;
      found = true;
    }
    return found;
  });
  if (targets.length === 0) return rows;

  return rows.map((row) => {
    let next: Record<string, unknown> | null = null;
    for (const field of targets) {
      const parsed = parseIsoDateValue(row[field]);
      if (parsed) {
        next = next ?? { ...row };
        next[field] = parsed;
      }
    }
    return next ?? row;
  });
}

export function roundUpToNiceStep(value: number) {
  if (value <= 0) return 1;
  if (value <= 5) return Math.ceil(value);
  if (value <= 10) return Math.ceil(value / 2) * 2;
  if (value <= 25) return Math.ceil(value / 5) * 5;
  if (value <= 50) return Math.ceil(value / 10) * 10;
  if (value <= 100) return Math.ceil(value / 20) * 20;
  if (value <= 250) return Math.ceil(value / 50) * 50;
  if (value <= 500) return Math.ceil(value / 100) * 100;
  if (value <= 1000) return Math.ceil(value / 200) * 200;
  return Math.ceil(value / 20) * 20;
}

export function isNumericType(type: string): boolean {
  return /int|float|double|decimal|numeric|real|bigint|smallint|tinyint/i.test(type);
}

/** A finite number or null. A missing value (null, undefined, empty text) is null, never 0 (`Number(null)` is 0). */
export function toFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) return null;
  const numericValue = typeof value === "number" ? value : Number(value);
  return Number.isFinite(numericValue) ? numericValue : null;
}

/** True when no row has a value in the column (all null, undefined or empty text): a bar of it would be a bar of 0. */
export function columnHasNoValues(rows: Record<string, unknown>[], column: string): boolean {
  return rows.every((row) => toFiniteNumber(row[column]) === null);
}

export function alignSvgTopLeft(markup: string) {
  if (!markup.includes("<svg") || typeof document === "undefined") return markup;
  const container = document.createElement("div");
  container.innerHTML = markup;
  const targetSvg = Array.from(container.querySelectorAll("svg")).find(
    (svg) => !Array.from(svg.classList).some((className) => className.endsWith("-ramp"))
  );
  if (!targetSvg) return markup;
  targetSvg.setAttribute("preserveAspectRatio", "xMinYMin meet");
  return container.innerHTML;
}

export function injectSvgStyle(markup: string, style: string) {
  if (!markup.includes("<svg")) return markup;
  if (markup.includes('style="')) {
    return markup.replace(/style="([^"]*)"/, (_match, existing) => `style="${existing}; ${style}"`);
  }
  return markup.replace("<svg", `<svg style="${style}"`);
}

export function normalizeSvgImageHref(markup: string) {
  return markup.replace(/\sxlink:href=/g, " href=");
}

export function compactSwatchLegendMarkup(markup: string) {
  const prefixMatch = markup.match(/class="([^"]*?(plot-[^"\s]+))-swatches\b/);
  const prefix = prefixMatch?.[2];
  if (!prefix || !markup.includes(`${prefix}-swatches-wrap`)) return markup;

  const compactLegendStyle = `<style>
:where(.${prefix}-swatches) { font-size: 9px !important; line-height: 1.05; margin-bottom: 0.35em !important; }
:where(.${prefix}-swatches-wrap) { align-items: flex-start !important; min-height: 22px !important; gap: 4px 6px; max-width: 100%; justify-content: flex-start !important; }
:where(.${prefix}-swatches-wrap .${prefix}-swatch) { margin-right: 0 !important; max-width: 180px; white-space: normal; overflow: visible; text-overflow: clip; line-height: 1.15; }
:where(.${prefix}-swatch > svg) { width: 10px; height: 10px; margin-right: 0.35em !important; flex: none; }
</style>`;

  return markup.replace("</style>", `</style>${compactLegendStyle}`);
}

export type SpikeLegendMode = "percent" | "compact" | "plain";

export function getSpikeLegendMode(values: number[], columnName?: string): SpikeLegendMode {
  const finiteValues = values.filter((value) => Number.isFinite(value) && value >= 0);
  if (finiteValues.length === 0) return "plain";
  const maxValue = Math.max(...finiteValues);
  if (isPercentageLikeColumnName(columnName) && maxValue <= 100) return "percent";
  if (maxValue >= 1000) return "compact";
  return "plain";
}

export function formatSpikeLegendValue(value: number, mode: SpikeLegendMode) {
  if (mode === "percent") {
    return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: value >= 10 ? 0 : 1 }).format(value)}%`;
  }
  if (mode === "compact") {
    return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
  }
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: value >= 10 ? 0 : 1 }).format(value);
}

export function getSpikeLengthRange(mode: SpikeLegendMode, maxValue: number) {
  if (mode === "percent") return [0, 64];
  if (mode === "compact") return [0, 110];
  return maxValue <= 100 ? [0, 80] : [0, 96];
}

export function buildSpikeLegendValues(values: number[], mode: SpikeLegendMode) {
  const finiteValues = values.filter((value) => Number.isFinite(value) && value > 0);
  if (finiteValues.length === 0) return [];
  const maxValue = Math.max(...finiteValues);
  if (mode === "percent" || mode === "plain") {
    const niceMax = roundUpToNiceStep(maxValue);
    const step = Math.max(1, niceMax / 4);
    return Array.from({ length: 4 }, (_, index) => step * (index + 1)).filter((value) => value <= niceMax);
  }
  const step = maxValue / 4;
  return Array.from({ length: 4 }, (_, index) => step * (index + 1)).filter((value) => value > 0);
}

export function buildSpikeLegendMarks(
  Plot: typeof PlotModule,
  values: number[],
  mode: SpikeLegendMode,
  stroke: string,
  frameAnchor: "bottom-right" | "bottom-left" | "top-right" | "top-left" = "bottom-right"
): PlotModule.Markish[] {
  const legendValues = buildSpikeLegendValues(values, mode);
  if (legendValues.length === 0) return [];

  return legendValues.flatMap((value, index) => {
    const dx = (index - legendValues.length) * 26;
    return [
      Plot.spike([value], { length: [value], dx, dy: -24, frameAnchor, stroke } as Record<string, unknown>),
      Plot.text([value], {
        text: [formatSpikeLegendValue(value, mode)],
        dx,
        dy: -8,
        frameAnchor,
        textAnchor: "middle",
      } as Record<string, unknown>),
    ];
  });
}

export function getFieldRequirement(
  entry: ChartCatalogEntry | null,
  chartType: ChartType | undefined,
  field: ChartFieldKey
): ChartFieldRequirement | null {
  if (entry?.fields) return entry.fields[field] ?? null;

  switch (chartType) {
    case "histogram": return field === "x" ? "required" : null;
    case "heatmap":
      if (field === "x" || field === "y") return "required";
      return field === "color" ? "optional" : null;
    case "choropleth": return field === "x" || field === "y" ? "required" : null;
    case "geoPoint":
      if (field === "x") return "required";
      return field === "color" || field === "size" ? "optional" : null;
    case "spike":
      if (field === "x" || field === "length") return "required";
      return field === "color" ? "optional" : null;
    case "arc":
      if (field === "x" || field === "y" || field === "x2" || field === "y2") return "required";
      return field === "color" || field === "length" ? "optional" : null;
    case "link":
      if (field === "x" || field === "y" || field === "x2" || field === "y2") return "required";
      return field === "color" || field === "label" ? "optional" : null;
    case "scatter":
    case "dot":
      if (field === "x") return "required";
      if (field === "y") return chartType === "scatter" ? "required" : "optional";
      if (field === "color" || field === "size") return "optional";
      return null;
    case "box": return field === "x" || field === "y" ? "required" : null;
    case "stackedBar":
      if (field === "x" || field === "y" || field === "color") return "required";
      return null;
    case "waffle":
    case "waterfall":
    case "treemap":
      if (field === "x" || field === "y") return "required";
      return field === "color" ? "optional" : null;
    case "grid":
      if (field === "x" || field === "y" || field === "color") return "required";
      return field === "label" ? "optional" : null;
    case "bar":
    case "barY":
    case "barX":
    case "line":
    case "area":
    case "pie":
      if (field === "x" || field === "y") return "required";
      return field === "color" ? "optional" : null;
    default: return null;
  }
}

export function getMissingConfigFields(config: ChartConfig, entry: ChartCatalogEntry | null): ChartFieldKey[] {
  if (!config.chartType) return ["x"];
  return ALL_CHART_FIELDS.filter((field) => {
    if (getFieldRequirement(entry, config.chartType, field) !== "required") return false;
    switch (field) {
      case "x": return !config.xColumn;
      case "y": return !config.yColumn;
      case "x2": return !config.x2Column;
      case "y2": return !config.y2Column;
      case "color": return !config.colorColumn;
      case "size": return !config.sizeColumn;
      case "length": return !config.lengthColumn;
      case "label": return !config.labelColumn;
      case "facet": return !config.facetColumn;
    }
  });
}

export function isChartReady(config: ChartConfig, entry: ChartCatalogEntry | null): boolean {
  if (!config.chartType) return false;
  return getMissingConfigFields(config, entry).length === 0;
}

export function getChartSetupMessage(config: ChartConfig, entry: ChartCatalogEntry | null): string {
  if (!config.chartType) return t("charts.setup.noType");
  const missing = getMissingConfigFields(config, entry);
  if (missing.length === 0) return "";
  const fields = missing.map((field) => getFieldLabel(field, entry, config.chartType)).join(", ");
  return tp("charts.setup.missingFields", missing.length, { fields });
}

// ── Errores de configuración con código (no se comparan textos) ──────────────

export type ChartSetupErrorCode =
  | "geometry-column-missing"
  | "no-valid-geometries"
  | "grid-columns-invalid"
  | "sankey-same-columns"
  | "custom-bad-return";

const SETUP_ERROR_MESSAGES = {
  "geometry-column-missing": "charts.errors.geometryColumnMissing",
  "no-valid-geometries": "charts.errors.noValidGeometries",
  "grid-columns-invalid": "charts.errors.gridColumnsInvalid",
  "sankey-same-columns": "charts.errors.sankeySameColumns",
  "custom-bad-return": "charts.errors.customBadReturn",
} as const;

/** Problema de configuración de una gráfica: se reconoce por `code`, y su mensaje ya está en español. */
export class ChartSetupError extends Error {
  readonly code: ChartSetupErrorCode;

  constructor(code: ChartSetupErrorCode) {
    super(t(SETUP_ERROR_MESSAGES[code]));
    this.name = "ChartSetupError";
    this.code = code;
  }
}

/** Letra legible (oscura o clara) sobre un fondo dado: la de mayor contraste. */
export function pickLabelColor(backgroundHex: string): string {
  try {
    return contrastRatio(chartTheme.colors.ink, backgroundHex) >= contrastRatio(chartTheme.colors.inkOnDark, backgroundHex)
      ? chartTheme.colors.ink
      : chartTheme.colors.inkOnDark;
  } catch {
    return chartTheme.colors.inkOnDark;
  }
}

export type GridCartogramDatum = {
  gridX: number;
  gridY: number;
  value: number;
  label: string | null;
};

export function buildGridCartogramData(
  data: Record<string, unknown>[],
  xColumn: string,
  yColumn: string,
  valueColumn: string,
  labelColumn?: string
): GridCartogramDatum[] {
  return data.flatMap((row) => {
    const gridX = toFiniteNumber(row[xColumn]);
    const gridY = toFiniteNumber(row[yColumn]);
    const value = toFiniteNumber(row[valueColumn]);
    if (gridX === null || gridY === null || value === null) return [];
    return [{
      gridX,
      gridY,
      value,
      label:
        labelColumn && row[labelColumn] !== undefined && row[labelColumn] !== null
          ? String(row[labelColumn])
          : null,
    }];
  });
}

export function isGridRatioDomain(values: number[]) {
  return values.length > 0 && values.every((value) => value > 0) && Math.min(...values) < 1 && Math.max(...values) > 1;
}

export function formatGridCartogramValue(value: number, ratioDomain: boolean) {
  if (ratioDomain) {
    const percentChange = (value - 1) * 100;
    const rounded = Math.abs(percentChange) >= 10 ? Math.round(percentChange) : Math.round(percentChange * 10) / 10;
    return `${rounded > 0 ? "+" : ""}${rounded}%`;
  }
  if (Math.abs(value) >= 1000) {
    return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
  }
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: Math.abs(value) >= 10 ? 0 : 1 }).format(value);
}

export function buildWaterfallData(
  data: Record<string, unknown>[],
  xColumn: string,
  yColumn: string,
  colorColumn?: string
) {
  let runningTotal = 0;
  return data.flatMap((row) => {
    const change = toFiniteNumber(row[yColumn]);
    const step = row[xColumn];
    if (change === null || step === undefined || step === null) return [];
    const start = runningTotal;
    const end = runningTotal + change;
    runningTotal = end;
    return [{
      step: String(step),
      start,
      end,
      change,
      label: change > 0 ? `+${change}` : `${change}`,
      fill:
        colorColumn && row[colorColumn] !== undefined && row[colorColumn] !== null
          ? String(row[colorColumn])
          : change >= 0 ? "Increase" : "Decrease",
    }];
  });
}

export function aggregateCategoryValues(
  data: Record<string, unknown>[],
  categoryColumn: string,
  valueColumn: string,
  reducer: "sum" | "mean",
  groupColumn?: string
) {
  const grouped = new Map<string, { category: string; group?: string; total: number; count: number }>();
  data.forEach((row) => {
    const category = row[categoryColumn];
    const numericValue = toFiniteNumber(row[valueColumn]);
    if (category === undefined || category === null || numericValue === null) return;
    const groupValue =
      groupColumn && row[groupColumn] !== undefined && row[groupColumn] !== null
        ? String(row[groupColumn])
        : undefined;
    const key = `${String(category)}__${groupValue ?? ""}`;
    const current = grouped.get(key) ?? {
      category: String(category),
      ...(groupValue ? { group: groupValue } : {}),
      total: 0,
      count: 0,
    };
    current.total += numericValue;
    current.count += 1;
    grouped.set(key, current);
  });
  return Array.from(grouped.values()).map((entry) => ({
    category: entry.category,
    value: reducer === "mean" ? entry.total / Math.max(entry.count, 1) : entry.total,
    ...(entry.group ? { group: entry.group } : {}),
  }));
}

export function getWaffleUnit(values: number[], columnName?: string) {
  const finiteValues = values.filter((value) => Number.isFinite(value) && value > 0);
  if (finiteValues.length === 0) return 1;
  const maxValue = Math.max(...finiteValues);
  if (isPercentageLikeColumnName(columnName) && maxValue <= 100) return 1;
  return Math.max(1, roundUpToNiceStep(maxValue / 80));
}

export function buildWaffleMark(
  Plot: typeof PlotModule,
  data: Record<string, unknown>[],
  options: { x: string; y: string; fill?: string; reducer?: "sum" | "mean" }
) {
  const reducer = options.reducer ?? getReducerForColumnName(options.y);
  const waffleData = aggregateCategoryValues(data, options.x, options.y, reducer, options.fill);
  const unit = getWaffleUnit(waffleData.map((entry) => entry.value), options.y);
  return Plot.waffleY(waffleData, {
    x: "category",
    y: "value",
    fill: options.fill ? "group" : BASE_CHART_COLOR,
    unit,
  } as Record<string, unknown>);
}
