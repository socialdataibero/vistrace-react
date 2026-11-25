import type { ChartConfig } from "@/types/nodes";
import { getReducerForColumnName } from "./chartUtils";

export type XLabelsSetting = "horizontal" | "diagonal" | "vertical";
export type OrderSetting = "desc" | "asc";
export type AggregateSetting = "sum" | "mean" | "median" | "min" | "max";
export type GridSetting = "on" | "off";

export interface ChartSettings {
  xLabels?: XLabelsSetting;
  order?: OrderSetting;
  aggregate?: AggregateSetting;
  grid?: GridSetting;
  showValues?: boolean;
}

export type SettingKey = keyof ChartSettings;
export type ChartConfigWithSettings = ChartConfig & { chartSettings?: ChartSettings };

export const DIRECT_CHART_IDS = [
  "vertical-bar", "horizontal-bar", "grouped-bar", "stacked-bar", "histogram",
  "temporal-histogram", "line-chart", "multi-series-line", "area-chart", "scatterplot", "bubble-chart",
  "dot-comparison", "beeswarm", "box-plot", "faceted-dodge", "barcode-strip-plot", "heatmap",
  "grid-cartogram", "link-chart",
] as const;
export type DirectChartId = (typeof DIRECT_CHART_IDS)[number];

const ALIASES: Record<string, DirectChartId> = {
  bar: "vertical-bar",
  barY: "vertical-bar",
  barX: "horizontal-bar",
  line: "line-chart",
  area: "area-chart",
  histogram: "histogram",
  scatter: "scatterplot",
  "color-scatterplot": "scatterplot",
  dot: "dot-comparison",
  box: "box-plot",
  link: "link-chart",
};

/** variantId = getChartCatalogEntry(chartCatalogId, chartType)?.id ?? chartType; aliases per F11. */
export function resolveDirectChart(variantId: string | undefined): DirectChartId | null {
  if (!variantId) return null;
  if ((DIRECT_CHART_IDS as readonly string[]).includes(variantId)) return variantId as DirectChartId;
  if (Object.prototype.hasOwnProperty.call(ALIASES, variantId)) return ALIASES[variantId];
  return null;
}

const X_LABELS: readonly string[] = ["horizontal", "diagonal", "vertical"];
const ORDERS: readonly string[] = ["desc", "asc"];
const AGGREGATES: readonly string[] = ["sum", "mean", "median", "min", "max"];
const GRIDS: readonly string[] = ["on", "off"];

/** Whitelist: unknown keys or values are dropped. Never throws. */
export function readChartSettings(config: unknown): ChartSettings {
  const out: ChartSettings = {};
  try {
    if (!config || typeof config !== "object") return out;
    const raw = (config as { chartSettings?: unknown }).chartSettings;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    const r = raw as Record<string, unknown>;
    if (typeof r.xLabels === "string" && X_LABELS.includes(r.xLabels)) out.xLabels = r.xLabels as XLabelsSetting;
    if (typeof r.order === "string" && ORDERS.includes(r.order)) out.order = r.order as OrderSetting;
    if (typeof r.aggregate === "string" && AGGREGATES.includes(r.aggregate)) out.aggregate = r.aggregate as AggregateSetting;
    if (typeof r.grid === "string" && GRIDS.includes(r.grid)) out.grid = r.grid as GridSetting;
    if (typeof r.showValues === "boolean") out.showValues = r.showValues;
  } catch {
    return {};
  }
  return out;
}

export function applicableSettings(chart: DirectChartId, fields: { colorColumn?: string }): SettingKey[] {
  const hasColor = Boolean(fields.colorColumn);
  const keys: SettingKey[] = [];
  switch (chart) {
    case "vertical-bar":
      keys.push("xLabels", "order", "aggregate", "grid");
      if (!hasColor) keys.push("showValues");
      break;
    case "horizontal-bar":
      keys.push("order", "aggregate", "grid");
      if (!hasColor) keys.push("showValues");
      break;
    case "grouped-bar":
      keys.push("xLabels", "aggregate", "grid", "showValues");
      break;
    case "stacked-bar":
      keys.push("xLabels", "order", "aggregate", "grid");
      break;
    case "dot-comparison":
      keys.push("xLabels", "order", "aggregate", "grid", "showValues");
      break;
    case "box-plot":
    case "faceted-dodge":
      keys.push("xLabels", "grid");
      break;
    case "heatmap":
      keys.push("xLabels");
      if (hasColor) keys.push("aggregate");
      keys.push("grid");
      break;
    case "grid-cartogram":
      keys.push("showValues");
      break;
    default:
      keys.push("grid");
  }
  return keys;
}

function defaultShowValues(chart: DirectChartId): boolean {
  return chart === "grid-cartogram";
}

/** The next stored object: a value equal to automatic or to the default deletes the key; undefined when empty. */
export function withSetting(
  current: ChartSettings,
  chart: DirectChartId,
  key: SettingKey,
  value: XLabelsSetting | OrderSetting | AggregateSetting | GridSetting | boolean | ""
): ChartSettings | undefined {
  const next: ChartSettings = { ...readChartSettings({ chartSettings: current }) };
  delete next[key];
  if (value !== "") {
    switch (key) {
      case "xLabels":
        if (typeof value === "string" && X_LABELS.includes(value)) next.xLabels = value as XLabelsSetting;
        break;
      case "order":
        if (typeof value === "string" && ORDERS.includes(value)) next.order = value as OrderSetting;
        break;
      case "aggregate":
        if (typeof value === "string" && AGGREGATES.includes(value)) next.aggregate = value as AggregateSetting;
        break;
      case "grid":
        if (typeof value === "string" && GRIDS.includes(value)) next.grid = value as GridSetting;
        break;
      case "showValues":
        if (typeof value === "boolean" && value !== defaultShowValues(chart)) next.showValues = value;
        break;
    }
  }
  return Object.keys(next).length === 0 ? undefined : next;
}

export interface ResolvedSettings {
  rotation: "auto" | 0 | -45 | -90;
  order: "auto" | OrderSetting;
  reducer: AggregateSetting;
  grid: boolean;
  showValues: boolean;
}

type FieldPick = Pick<ChartConfig, "xColumn" | "yColumn" | "colorColumn">;

/** Today's reducer: heatmap takes the median; horizontal-bar reads the name of X; the rest the name of Y. */
export function automaticReducer(chart: DirectChartId, fields: FieldPick): "sum" | "mean" | "median" {
  if (chart === "heatmap") return "median";
  return getReducerForColumnName(chart === "horizontal-bar" ? fields.xColumn : fields.yColumn);
}

const ROTATIONS = { horizontal: 0, diagonal: -45, vertical: -90 } as const;

/** Settings that do not apply to the type resolve to automatic. reducer = explicit or automatic. */
export function resolveSettings(chart: DirectChartId, stored: ChartSettings, fields: FieldPick): ResolvedSettings {
  const clean = readChartSettings({ chartSettings: stored });
  const ok = new Set(applicableSettings(chart, fields));
  const automaticGrid = chart !== "link-chart" && chart !== "grid-cartogram";
  return {
    rotation: ok.has("xLabels") && clean.xLabels ? ROTATIONS[clean.xLabels] : "auto",
    order: ok.has("order") && clean.order ? clean.order : "auto",
    reducer: ok.has("aggregate") && clean.aggregate ? clean.aggregate : automaticReducer(chart, fields),
    grid: ok.has("grid") && clean.grid ? clean.grid === "on" : automaticGrid,
    showValues: ok.has("showValues") && clean.showValues !== undefined ? clean.showValues : defaultShowValues(chart),
  };
}
