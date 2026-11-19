import type { ChartIconName } from "@/components/charts/picker/chart-icons-lucide-outline";
import type { ChartType } from "@/types/nodes";
import { t } from "@/i18n";

export type ChartGallerySection =
  | "COMPARISON"
  | "DISTRIBUTION"
  | "TIME"
  | "RELATIONSHIP"
  | "PART-TO-WHOLE"
  | "MAPS"
  | "FLOW";

export type ChartFieldKey = "x" | "y" | "x2" | "y2" | "color" | "size" | "length" | "label" | "facet";
export type ChartFieldRequirement = "required" | "optional";

export interface ChartCatalogEntry {
  id: string;
  label: string;
  iconName: ChartIconName;
  section: ChartGallerySection;
  description: string;
  supported: boolean;
  chartType?: ChartType;
  fields?: Partial<Record<ChartFieldKey, ChartFieldRequirement>>;
}

export const CHART_GALLERY_SECTIONS: ChartGallerySection[] = [
  "COMPARISON",
  "DISTRIBUTION",
  "TIME",
  "RELATIONSHIP",
  "PART-TO-WHOLE",
  "MAPS",
  "FLOW",
];

/** Etiqueta visible de una sección de la galería (el id de la sección no cambia). */
export function getChartSectionLabel(section: ChartGallerySection): string {
  switch (section) {
    case "COMPARISON": return t("charts.sections.comparison");
    case "DISTRIBUTION": return t("charts.sections.distribution");
    case "TIME": return t("charts.sections.time");
    case "RELATIONSHIP": return t("charts.sections.relationship");
    case "PART-TO-WHOLE": return t("charts.sections.partToWhole");
    case "MAPS": return t("charts.sections.maps");
    case "FLOW": return t("charts.sections.flow");
  }
}

export const CHART_CATALOG: ChartCatalogEntry[] = [
  {
    id: "vertical-bar",
    label: t("charts.catalog.verticalBar.label"),
    iconName: "ChartColumns",
    section: "COMPARISON",
    description: t("charts.catalog.verticalBar.description"),
    supported: true,
    chartType: "bar",
    fields: { x: "required", y: "required", color: "optional" },
  },
  {
    id: "horizontal-bar",
    label: t("charts.catalog.horizontalBar.label"),
    iconName: "ChartBars",
    section: "COMPARISON",
    description: t("charts.catalog.horizontalBar.description"),
    supported: true,
    chartType: "barX",
    fields: { x: "required", y: "required", color: "optional" },
  },
  {
    id: "grouped-bar",
    label: t("charts.catalog.groupedBar.label"),
    iconName: "ChartGrouped",
    section: "COMPARISON",
    description: t("charts.catalog.groupedBar.description"),
    supported: true,
    chartType: "bar",
    fields: { y: "required", color: "required", facet: "required" },
  },
  {
    id: "histogram",
    label: t("charts.catalog.histogram.label"),
    iconName: "ChartHistogram",
    section: "DISTRIBUTION",
    description: t("charts.catalog.histogram.description"),
    supported: true,
    chartType: "histogram",
    fields: { x: "required" },
  },
  {
    id: "stacked-bar",
    label: t("charts.catalog.stackedBar.label"),
    iconName: "ChartStacked",
    section: "PART-TO-WHOLE",
    description: t("charts.catalog.stackedBar.description"),
    supported: true,
    chartType: "stackedBar",
    fields: { x: "required", y: "required", color: "required" },
  },
  {
    id: "temporal-histogram",
    label: t("charts.catalog.temporalHistogram.label"),
    iconName: "ChartTemporal",
    section: "TIME",
    description: t("charts.catalog.temporalHistogram.description"),
    supported: true,
    chartType: "histogram",
    fields: { x: "required" },
  },
  {
    id: "line-chart",
    label: t("charts.catalog.lineChart.label"),
    iconName: "ChartLine",
    section: "TIME",
    description: t("charts.catalog.lineChart.description"),
    supported: true,
    chartType: "line",
    fields: { x: "required", y: "required", color: "optional" },
  },
  {
    id: "multi-series-line",
    label: t("charts.catalog.multiSeriesLine.label"),
    iconName: "ChartMultiLine",
    section: "TIME",
    description: t("charts.catalog.multiSeriesLine.description"),
    supported: true,
    chartType: "line",
    fields: { x: "required", y: "required", color: "required" },
  },
  {
    id: "area-chart",
    label: t("charts.catalog.areaChart.label"),
    iconName: "ChartArea",
    section: "TIME",
    description: t("charts.catalog.areaChart.description"),
    supported: true,
    chartType: "area",
    fields: { x: "required", y: "required", color: "optional" },
  },
  {
    id: "scatterplot",
    label: t("charts.catalog.scatterplot.label"),
    iconName: "ChartScatter",
    section: "RELATIONSHIP",
    description: t("charts.catalog.scatterplot.description"),
    supported: true,
    chartType: "scatter",
    fields: { x: "required", y: "required", color: "optional" },
  },
  {
    id: "bubble-chart",
    label: t("charts.catalog.bubbleChart.label"),
    iconName: "ChartBubble",
    section: "RELATIONSHIP",
    description: t("charts.catalog.bubbleChart.description"),
    supported: true,
    chartType: "scatter",
    fields: { x: "required", y: "required", size: "required", color: "optional" },
  },
  {
    id: "dot-comparison",
    label: t("charts.catalog.dotComparison.label"),
    iconName: "ChartDotPlot",
    section: "COMPARISON",
    description: t("charts.catalog.dotComparison.description"),
    supported: true,
    chartType: "dot",
    fields: { x: "required", y: "required", color: "optional" },
  },
  {
    id: "beeswarm",
    label: t("charts.catalog.beeswarm.label"),
    iconName: "ChartBeeswarm",
    section: "DISTRIBUTION",
    description: t("charts.catalog.beeswarm.description"),
    supported: true,
    chartType: "dot",
    fields: { x: "required", color: "optional" },
  },
  {
    id: "box-plot",
    label: t("charts.catalog.boxPlot.label"),
    iconName: "ChartBoxPlot",
    section: "DISTRIBUTION",
    description: t("charts.catalog.boxPlot.description"),
    supported: true,
    chartType: "box",
    fields: { x: "required", y: "required" },
  },
  {
    id: "faceted-dodge",
    label: t("charts.catalog.facetedDodge.label"),
    iconName: "ChartFaceted",
    section: "DISTRIBUTION",
    description: t("charts.catalog.facetedDodge.description"),
    supported: true,
    chartType: "dot",
    fields: { x: "required", facet: "required", color: "optional" },
  },
  {
    id: "barcode-strip-plot",
    label: t("charts.catalog.barcodeStripPlot.label"),
    iconName: "ChartStrip",
    section: "DISTRIBUTION",
    description: t("charts.catalog.barcodeStripPlot.description"),
    supported: true,
    chartType: "dot",
    fields: { x: "required", y: "optional", color: "optional" },
  },
  {
    id: "heatmap",
    label: t("charts.catalog.heatmap.label"),
    iconName: "ChartHeatmap",
    section: "RELATIONSHIP",
    description: t("charts.catalog.heatmap.description"),
    supported: true,
    chartType: "heatmap",
    fields: { x: "required", y: "required", color: "optional" },
  },
  {
    id: "treemap",
    label: t("charts.catalog.treemap.label"),
    iconName: "ChartTreemap",
    section: "PART-TO-WHOLE",
    description: t("charts.catalog.treemap.description"),
    supported: true,
    chartType: "treemap",
    fields: { x: "required", y: "required", color: "optional" },
  },
  {
    id: "waffle-chart",
    label: t("charts.catalog.waffleChart.label"),
    iconName: "ChartWaffle",
    section: "PART-TO-WHOLE",
    description: t("charts.catalog.waffleChart.description"),
    supported: true,
    chartType: "waffle",
    fields: { x: "required", y: "required", color: "optional" },
  },
  {
    id: "waterfall-chart",
    label: t("charts.catalog.waterfallChart.label"),
    iconName: "ChartWaterfall",
    section: "PART-TO-WHOLE",
    description: t("charts.catalog.waterfallChart.description"),
    supported: true,
    chartType: "waterfall",
    fields: { x: "required", y: "required", color: "optional" },
  },
  {
    id: "world-choropleth",
    label: t("charts.catalog.worldChoropleth.label"),
    iconName: "ChartChoropleth",
    section: "MAPS",
    description: t("charts.catalog.worldChoropleth.description"),
    supported: true,
    chartType: "choropleth",
    fields: { x: "required", y: "required" },
  },
  {
    id: "dot-map",
    label: t("charts.catalog.dotMap.label"),
    iconName: "ChartBubbleMap",
    section: "MAPS",
    description: t("charts.catalog.dotMap.description"),
    supported: true,
    chartType: "geoPoint",
    fields: { x: "required", size: "optional", color: "optional" },
  },
  {
    id: "spike-map",
    label: t("charts.catalog.spikeMap.label"),
    iconName: "ChartTemporal",
    section: "MAPS",
    description: t("charts.catalog.spikeMap.description"),
    supported: true,
    chartType: "spike",
    fields: { x: "required", length: "required", color: "optional" },
  },
  {
    id: "grid-cartogram",
    label: t("charts.catalog.gridCartogram.label"),
    iconName: "ChartCartogram",
    section: "MAPS",
    description: t("charts.catalog.gridCartogram.description"),
    supported: true,
    chartType: "grid",
    fields: { x: "required", y: "required", color: "required", label: "optional" },
  },
  {
    id: "link-chart",
    label: t("charts.catalog.linkChart.label"),
    iconName: "ChartLink",
    section: "FLOW",
    description: t("charts.catalog.linkChart.description"),
    supported: true,
    chartType: "link",
    fields: { x: "required", y: "required", x2: "required", y2: "required", color: "optional", label: "optional" },
  },
  {
    id: "sankey-diagram",
    label: t("charts.catalog.sankeyDiagram.label"),
    iconName: "ChartSankey",
    section: "FLOW",
    description: t("charts.catalog.sankeyDiagram.description"),
    supported: true,
    chartType: "sankey",
    fields: { x: "required", y: "required", size: "required", color: "optional" },
  },
];

const CHART_CATALOG_BY_ID = new Map(CHART_CATALOG.map((entry) => [entry.id, entry]));

const FALLBACK_CATALOG_BY_TYPE: Partial<Record<ChartType, string>> = {
  scatter: "scatterplot",
  dot: "dot-comparison",
  histogram: "histogram",
  bar: "vertical-bar",
  barY: "vertical-bar",
  barX: "horizontal-bar",
  line: "line-chart",
  area: "area-chart",
  box: "box-plot",
  heatmap: "heatmap",
  stackedBar: "stacked-bar",
  waffle: "waffle-chart",
  waterfall: "waterfall-chart",
  treemap: "treemap",
  grid: "grid-cartogram",
  link: "link-chart",
  choropleth: "world-choropleth",
  geoPoint: "dot-map",
  spike: "spike-map",
  sankey: "sankey-diagram",
};

export function getChartCatalogEntry(
  chartCatalogId?: string,
  chartType?: ChartType
): ChartCatalogEntry | null {
  if (chartCatalogId) {
    return CHART_CATALOG_BY_ID.get(chartCatalogId) ?? null;
  }

  if (!chartType) return null;
  const fallback = FALLBACK_CATALOG_BY_TYPE[chartType];
  return fallback ? CHART_CATALOG_BY_ID.get(fallback) ?? null : null;
}
