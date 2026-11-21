"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type * as PlotModule from "@observablehq/plot";
import { FiAlertTriangle, FiChevronsLeft, FiChevronsRight, FiPlay } from "react-icons/fi";
import { LuChartColumnBig } from "react-icons/lu";
import { DAGNode } from "@/engine/types";
import { ChartConfig, ChartType, ColumnInfo } from "@/types/nodes";
import { useDagStore } from "@/stores/dagStore";
import { t } from "@/i18n";
import Tooltip from "@/components/ui/Tooltip";
import { humanizeError, type HumanError } from "@/lib/errorMessages";
import { capturePlotWarnings, describePlotWarnings, stripPlotWarningGlyph, type ChartWarning, type PlotColumnTypes, type PlotScaleColumns } from "@/lib/chartWarnings";
import {
  CHART_CATALOG,
  CHART_GALLERY_SECTIONS,
  getChartCatalogEntry,
  getChartSectionLabel,
  type ChartCatalogEntry,
  type ChartFieldKey,
} from "@/lib/chartCatalog";
import { getColumnOptions, getFieldOrder, getIncompatibleChartConfigPatch } from "@/lib/chartFields";
import { chartIconRegistry } from "@/components/charts/picker/chart-icons-lucide-outline";
import { findGeometryColumn } from "@/lib/geospatial";
import { inferChartConfigDefaults } from "@/lib/aiChartDefaults";
import {
  buildStackedSortOptions,
  buildTipMarkOptions,
  computeCategoricalYMargin,
  computeMaxGroupSum,
  computePlotSize,
  computeYMargin,
  detectsHighVariance,
  getCompactAxisMargin,
  getMarginBottomForLabels,
  getOrdinalTickSpacing,
  getXTickRotation,
  sampleOrdinalTicks,
  resolveStripChartMode,
  shouldShowInlineCategoricalLegend,
} from "@/lib/chartBarUtils";

// ── Utilities from chart/ ─────────────────────────────────────────────────────
import {
  BASE_CHART_COLOR,
  MAX_INLINE_CATEGORICAL_LEGEND_ITEMS,
  alignSvgTopLeft,
  compactSwatchLegendMarkup,
  injectSvgStyle,
  isChartReady,
  isNumericType,
  getChartSetupMessage,
  getFieldRequirement,
  getFieldLabel,
  mergeAxisDisplayOptions,
  getAxisLabel,
  normalizeSvgImageHref,
  coerceTemporalColumns,
  ChartSetupError,
  type ChartSetupErrorCode,
} from "./chartUtils";
import { chartTheme } from "./chartTheme";
import CodeChartSurface, { clearChartRunMarker, type CodeChartError, type CodeChartState } from "./sandbox/CodeChartSurface";
import ChartFrame from "./ChartFrame";
import { chartExtrasPatch, readChartExtras } from "./chartConfigExtras";
import { useRunShortcutLabel } from "../shared/useRunShortcutLabel";

// ── Chart builders ────────────────────────────────────────────────────────────
import {
  buildStackedBar,
  buildGroupedBar,
  buildVerticalBar,
  buildHorizontalBar,
  buildWaffleChart,
  buildWaterfallChart,
} from "./chartTypes/BarCharts";
import {
  buildLineChart,
  buildMultiSeriesLine,
  buildAreaChart,
  buildHistogram,
} from "./chartTypes/LineAreaCharts";
import {
  buildScatterChart,
  buildBubbleChart,
  buildBeeswarm,
  buildFacetedDodge,
  buildDotComparison,
  buildBoxPlot,
  buildBarcodeStripPlot,
} from "./chartTypes/ScatterCharts";
import { buildHeatmap } from "./chartTypes/DistribCharts";
import {
  buildTreemap,
  buildGridCartogram,
  buildLinkChart,
  buildSankeyDiagram,
  buildPieChart,
  buildChoropleth,
  buildDotMap,
  buildSpikeMap,
  buildArcMap,
} from "./chartTypes/SpecialCharts";

// ── Types ─────────────────────────────────────────────────────────────────────

interface Props {
  node: DAGNode;
  presentationMode?: boolean;
}

type TabId = "type" | "data" | "options" | "customs";

interface ChartTypeButtonProps {
  entry: ChartCatalogEntry;
  isSelected: boolean;
  onSelect: () => void;
}

// ── Sub-components ────────────────────────────────────────────────────────────

function ChartTypeButton({ entry, isSelected, onSelect }: ChartTypeButtonProps) {
  const Icon = chartIconRegistry[entry.iconName];
  return (
    <Tooltip mode="description" label={entry.supported ? entry.description : t("charts.type.comingSoon")}>
      <button
        type="button"
        className={`chart-type-btn ${isSelected ? "selected" : ""} ${entry.supported ? "" : "opacity-45 cursor-not-allowed"}`}
        onClick={onSelect}
        aria-pressed={isSelected}
        aria-disabled={entry.supported ? undefined : true}
      >
        <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" focusable="false" />
        <span className="text-[9px] leading-tight">{entry.label}</span>
      </button>
    </Tooltip>
  );
}

type ChartFailure =
  | { type: "setup"; code: ChartSetupErrorCode; message: string }
  | { type: "runtime"; human: HumanError };

const TEMPORAL_X_VARIANTS = ["line-chart", "line", "multi-series-line", "area-chart", "area", "temporal-histogram", "scatterplot", "color-scatterplot", "scatter", "bubble-chart"];
// Variants whose x axis is a band/point scale: crowded labels are thinned out for these.
const ORDINAL_X_VARIANTS = ["vertical-bar", "bar", "barY", "stacked-bar", "dot-comparison", "dot", "box-plot", "box", "waffle-chart", "waterfall-chart", "heatmap"];
const FLEXIBLE_X_VARIANTS = ["line-chart", "line", "multi-series-line", "area-chart", "area", "temporal-histogram", "scatterplot", "color-scatterplot", "scatter", "bubble-chart"];

// ── Main component ────────────────────────────────────────────────────────────

export default function ChartNodeBody({ node, presentationMode = false }: Props) {
  const config = node.config as ChartConfig;
  const { chartType, chartCatalogId, xColumn, yColumn, x2Column, y2Column, colorColumn, sizeColumn, lengthColumn, labelColumn, facetColumn, beeswarmAnchor, customCode, customEnabled, customBaseChartId } = config;
  const normalizedBeeswarmAnchor = beeswarmAnchor ?? "middle";
  const { subtitle: storedSubtitle, legend: legendMode } = readChartExtras(config);
  const hideLegend = legendMode === "hidden";
  const updateNodeConfig = useDagStore((s) => s.updateNodeConfig);
  const upstreamIds = useDagStore((s) => s.getUpstreamNodeIds(node.id));
  const upstreamNode = useDagStore((s) => upstreamIds[0] ? s.nodes[upstreamIds[0]] : undefined);
  const columns = useMemo(() => upstreamNode?.result?.columns ?? [], [upstreamNode?.result?.columns]);
  const data = useMemo(() => upstreamNode?.result?.rows ?? [], [upstreamNode?.result?.rows]);
  const geometryColumn = useMemo(() => findGeometryColumn(columns), [columns]);
  const catalogVariantId = getChartCatalogEntry(chartCatalogId, chartType)?.id ?? chartType ?? "";
  // Render-time derivation: ISO date strings on a temporal-capable x axis become Dates. `data` itself is untouched.
  const plotData = useMemo(
    () => (TEMPORAL_X_VARIANTS.includes(catalogVariantId) ? coerceTemporalColumns(data, columns, [xColumn]) : data),
    [data, columns, xColumn, catalogVariantId]
  );
  const previewRef = useRef<HTMLDivElement>(null);
  const customEditorRef = useRef<HTMLTextAreaElement>(null);
  const [activeTab, setActiveTab] = useState<TabId>("type");
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  const selectedCatalogEntry = useMemo(() => getChartCatalogEntry(chartCatalogId, chartType), [chartCatalogId, chartType]);
  const getCompatibleConfigPatch = React.useCallback((targetConfig: ChartConfig) => {
    const nextEntry = getChartCatalogEntry(targetConfig.chartCatalogId, targetConfig.chartType);
    return getIncompatibleChartConfigPatch(targetConfig, nextEntry, columns);
  }, [columns]);

  const savedCode = customCode && customCode.trim() ? customCode : undefined;
  const starterCustomCode = useMemo(
    () => buildCustomStarterCode({ xColumn, yColumn, sizeColumn, lengthColumn }, columns),
    [columns, xColumn, yColumn, sizeColumn, lengthColumn]
  );
  const [customDraft, setCustomDraft] = useState(savedCode ?? starterCustomCode);
  const runShortcut = useRunShortcutLabel();
  const [runToken, setRunToken] = useState(0);
  const [codeState, setCodeState] = useState<CodeChartState>({ phase: "loading" });
  const [copyFeedback, setCopyFeedback] = useState<"idle" | "copied">("idle");
  const [plotSize, setPlotSize] = useState({ width: 400, height: 220 });
  const [chartMarkup, setChartMarkup] = useState<string>("");
  const [chartFailure, setChartFailure] = useState<ChartFailure | null>(null);
  const [chartEmpty, setChartEmpty] = useState(false);
  const [chartWarnings, setChartWarnings] = useState<ChartWarning[]>([]);

  const syncCustomEditorHeight = () => {
    const editor = customEditorRef.current;
    if (!editor) return;
    editor.style.height = "260px";
    // Lines do not wrap: the horizontal scrollbar (and the border) sit outside scrollHeight, so they are added.
    editor.style.height = `${Math.max(260, editor.scrollHeight + editor.offsetHeight - editor.clientHeight)}px`;
  };

  // Resize observer
  useEffect(() => {
    const previewEl = previewRef.current;
    if (!previewEl || typeof ResizeObserver === "undefined") return;
    const updateSize = () => {
      const next = computePlotSize(previewEl.clientWidth, previewEl.clientHeight);
      setPlotSize((current) => current.width === next.width && current.height === next.height ? current : next);
    };
    updateSize();
    const observer = new ResizeObserver(() => updateSize());
    observer.observe(previewEl);
    return () => observer.disconnect();
  }, []);

  // Saved code is shown as it is; without it, the starter follows the step's columns while it is untouched.
  const lastStarterRef = useRef(starterCustomCode);
  const lastSavedRef = useRef(savedCode);
  useEffect(() => {
    const previousStarter = lastStarterRef.current;
    lastStarterRef.current = starterCustomCode;
    const savedChanged = lastSavedRef.current !== savedCode;
    lastSavedRef.current = savedCode;
    if (savedCode !== undefined) {
      if (savedChanged) setCustomDraft(savedCode);
      return;
    }
    setCustomDraft((draft) => (savedChanged || draft === previousStarter || !draft.trim() ? starterCustomCode : draft));
  }, [savedCode, starterCustomCode]);
  useEffect(() => { syncCustomEditorHeight(); }, [activeTab, customDraft]);
  useEffect(() => {
    if (copyFeedback !== "copied") return undefined;
    const timeout = window.setTimeout(() => setCopyFeedback("idle"), 1200);
    return () => window.clearTimeout(timeout);
  }, [copyFeedback]);

  useEffect(() => {
    if (customEnabled) return;
    const incompatiblePatch = getCompatibleConfigPatch(config);
    const sanitizedConfig = { ...config, ...incompatiblePatch } as ChartConfig;
    const defaultsPatch = inferChartConfigDefaults(sanitizedConfig, columns);
    const merged = { ...incompatiblePatch, ...defaultsPatch };
    const configPatch: Partial<ChartConfig> = {};
    for (const [key, value] of Object.entries(merged)) {
      if (!Object.is((config as Record<string, unknown>)[key], value)) {
        (configPatch as Record<string, unknown>)[key] = value;
      }
    }
    if (Object.keys(configPatch).length === 0) return;
    updateNodeConfig(node.id, configPatch);
  }, [columns, config, customEnabled, getCompatibleConfigPatch, node.id, updateNodeConfig]);

  // ── Main render effect ──────────────────────────────────────────────────────
  useEffect(() => {
    // A code chart is drawn by CodeChartSurface inside the sandbox: this effect only draws catalog charts.
    if (customEnabled || data.length === 0 || !isChartReady({ chartType, xColumn, yColumn, x2Column, y2Column, colorColumn, sizeColumn, lengthColumn, labelColumn, facetColumn }, selectedCatalogEntry)) {
      setChartMarkup("");
      setChartFailure(null);
      setChartEmpty(false);
      setChartWarnings([]);
      return;
    }

    let cancelled = false;

    async function renderChart() {
      try {
        const Plot = await import("@observablehq/plot");
        if (cancelled) return;

        // ── Standard chart path ──
        const marks: PlotModule.Markish[] = [];
        const plotOptions: Record<string, unknown> = {};
        const variantId = selectedCatalogEntry?.id ?? chartType ?? "";
        const spikeMapVariant = selectedCatalogEntry?.id === "spike-map";
        const geospatialVariant = ["world-choropleth", "dot-map", "spike-map", "arc-map"].includes(selectedCatalogEntry?.id ?? "");

        const ctx = { Plot, data: plotData, marks, plotOptions, plotSize, xColumn, yColumn, x2Column, y2Column, colorColumn, sizeColumn, lengthColumn, labelColumn, facetColumn, columns, geometryColumn: geometryColumn ?? undefined, normalizedBeeswarmAnchor, hideLegend };

        // ── Dispatch to chart builder ──
        let showColorLegend = false;
        let showGrid = true;
        let legendOptions: Record<string, unknown> | null = null;

        let result: { showColorLegend: boolean; legendOptions: Record<string, unknown> | null; showGrid: boolean };

        switch (variantId) {
          case "stacked-bar":          result = buildStackedBar(ctx); break;
          case "grouped-bar":          result = buildGroupedBar(ctx); break;
          case "vertical-bar":
          case "bar":
          case "barY":                 result = buildVerticalBar(ctx); break;
          case "horizontal-bar":
          case "barX":                 result = buildHorizontalBar(ctx); break;
          case "waffle-chart":         result = buildWaffleChart(ctx); break;
          case "waterfall-chart":      result = buildWaterfallChart(ctx); break;
          case "line-chart":
          case "line":                 result = buildLineChart(ctx); break;
          case "multi-series-line":    result = buildMultiSeriesLine(ctx); break;
          case "area-chart":
          case "area":                 result = buildAreaChart(ctx); break;
          case "temporal-histogram":
          case "histogram":            result = buildHistogram(ctx); break;
          case "faceted-dodge":        result = buildFacetedDodge(ctx); break;
          case "scatterplot":
          case "color-scatterplot":
          case "scatter":              result = buildScatterChart(ctx); break;
          case "bubble-chart":         result = buildBubbleChart(ctx); break;
          case "beeswarm":             result = buildBeeswarm(ctx); break;
          case "barcode-strip-plot":   result = buildBarcodeStripPlot(ctx); break;
          case "dot-comparison":
          case "dot":                  result = buildDotComparison(ctx); break;
          case "box-plot":
          case "box":                  result = buildBoxPlot(ctx); break;
          case "heatmap":              result = buildHeatmap(ctx); break;
          case "world-choropleth":     result = buildChoropleth(ctx); break;
          case "dot-map":              result = buildDotMap(ctx); break;
          case "spike-map":
          case "spike":                result = buildSpikeMap(ctx); break;
          case "arc-map":
          case "arc":                  result = await buildArcMap(ctx); break;
          case "treemap":              result = await buildTreemap(ctx); break;
          case "grid-cartogram":       result = buildGridCartogram(ctx); break;
          case "link-chart":
          case "link":                 result = buildLinkChart(ctx); break;
          case "sankey-diagram":       result = await buildSankeyDiagram(ctx); break;
          case "pie":                  result = buildPieChart(ctx); break;
          default:
            if (xColumn && yColumn) marks.push(Plot.barY(data, { x: xColumn, y: yColumn, fill: BASE_CHART_COLOR }));
            result = { showColorLegend: false, legendOptions: null, showGrid: true };
        }

        showColorLegend = result.showColorLegend;
        legendOptions = result.legendOptions;
        showGrid = result.showGrid;
        // «Leyenda: Oculta»: no Plot legend at all (swatches or colour ramp).
        if (hideLegend) { showColorLegend = false; legendOptions = null; }

        if (marks.length === 0) {
          if (!cancelled) { setChartMarkup(""); setChartFailure(null); setChartEmpty(true); setChartWarnings([]); }
          return;
        }

        // ── Post-processing (margin, axis labels, color legend) ──
        const { color: builderColorOptions, ...restPlotOptions } = plotOptions as Record<string, unknown> & { color?: Record<string, unknown> };
        const variantColorOptions = hideLegend && builderColorOptions ? { ...builderColorOptions, legend: false } : builderColorOptions;

        const categoricalYLabels = yColumn && ["horizontal-bar", "barX", "barcode-strip-plot", "heatmap"].includes(variantId)
          ? Array.from(new Set(data.map((row) => String((row as Record<string, unknown>)[yColumn] ?? ""))))
          : [];

        const dynamicMarginLeft =
          variantId === "grid-cartogram" || variantId === "grid" ? 12
          : variantId === "horizontal-bar" || variantId === "barX" ? computeCategoricalYMargin(categoricalYLabels)
          : variantId === "barcode-strip-plot" && Boolean(yColumn) ? computeCategoricalYMargin(categoricalYLabels)
          : variantId === "heatmap" && Boolean(yColumn) ? computeCategoricalYMargin(categoricalYLabels)
          : variantId === "stacked-bar" && xColumn && yColumn ? getCompactAxisMargin(computeMaxGroupSum(data as Record<string, unknown>[], xColumn, yColumn))
          : computeYMargin(variantId === "faceted-dodge" && xColumn ? data.map((row) => (row as Record<string, unknown>)[xColumn]) : yColumn ? data.map((row) => (row as Record<string, unknown>)[yColumn]) : []);

        const colorColumnInfo = colorColumn ? columns.find((c) => c.name === colorColumn) : undefined;
        const shouldSuppressCategoricalLegend = showColorLegend && Boolean(colorColumn) && Boolean(colorColumnInfo?.type) && !isNumericType(colorColumnInfo!.type) && !shouldShowInlineCategoricalLegend(data.map((row) => (row as Record<string, unknown>)[colorColumn as string]), MAX_INLINE_CATEGORICAL_LEGEND_ITEMS);
        if (shouldSuppressCategoricalLegend) { showColorLegend = false; legendOptions = null; }

        const resolvedColorOptions = variantColorOptions
          ? { ...variantColorOptions, ...(showColorLegend ? { legend: true, ...(variantId === "treemap" ? { marginLeft: dynamicMarginLeft } : {}) } : {}) }
          : showColorLegend ? { ...(legendOptions ?? { legend: true }), marginLeft: dynamicMarginLeft } : undefined;

        const xIsTemporal = plotData !== data;
        const xAxisValues = xColumn ? plotData.map((row) => (row as Record<string, unknown>)[xColumn]) : [];
        const yAxisValues = variantId === "stacked-bar" && xColumn && yColumn
          ? Array.from(new Map(data.reduce((acc, row) => { const r = row as Record<string, unknown>; const key = String(r[xColumn]); const val = typeof r[yColumn] === "number" ? (r[yColumn] as number) : Number(r[yColumn]); acc.set(key, (acc.get(key) ?? 0) + (Number.isFinite(val) ? val : 0)); return acc; }, new Map<string, number>())).values())
          : variantId === "faceted-dodge" && xColumn ? data.map((row) => (row as Record<string, unknown>)[xColumn])
          : yColumn ? data.map((row) => (row as Record<string, unknown>)[yColumn]) : [];

        const suppressXLabel = ["vertical-bar", "bar", "barY", "stacked-bar", "grouped-bar", "dot-comparison", "dot", "waffle-chart"].includes(variantId);
        const suppressYLabel = ["horizontal-bar", "barX", "barcode-strip-plot", "heatmap"].includes(variantId);

        const resolvedXAxisOptionsBase = mergeAxisDisplayOptions(restPlotOptions.x, getAxisLabel("x", selectedCatalogEntry, chartType, xColumn, yColumn), xColumn, xAxisValues);
        const resolvedXAxisOptions = suppressXLabel ? { ...(resolvedXAxisOptionsBase && typeof resolvedXAxisOptionsBase === "object" ? (resolvedXAxisOptionsBase as Record<string, unknown>) : {}), label: null } : resolvedXAxisOptionsBase;
        const resolvedYAxisOptionsBase = mergeAxisDisplayOptions(restPlotOptions.y, getAxisLabel("y", selectedCatalogEntry, chartType, variantId === "faceted-dodge" ? xColumn : yColumn, xColumn), variantId === "faceted-dodge" ? xColumn : yColumn, yAxisValues);
        const resolvedYAxisOptions = suppressYLabel ? { ...(resolvedYAxisOptionsBase && typeof resolvedYAxisOptionsBase === "object" ? (resolvedYAxisOptionsBase as Record<string, unknown>) : {}), label: null } : resolvedYAxisOptionsBase;

        // Thin out crowded ordinal x ticks so hundreds of labels do not overlap into a black band.
        const xRawValues = xColumn && !xIsTemporal ? plotData.map((row) => (row as Record<string, unknown>)[xColumn]).filter((value) => value !== null && value !== undefined) : [];
        // Only plain text values: some builders stringify x, so ticks of another type would not match the scale domain.
        const xHasCustomSort = variantId === "stacked-bar"; // bars are drawn sorted by total, not alphabetically
        const xIsOrdinal = !xHasCustomSort && (ORDINAL_X_VARIANTS.includes(variantId) || FLEXIBLE_X_VARIANTS.includes(variantId)) && xRawValues.length > 0 && xRawValues.every((value) => typeof value === "string");
        let sampledXTicks: unknown[] | undefined;
        if (xIsOrdinal && xRawValues.length > 0) {
          const xTickRotateForSampling = restPlotOptions.x && typeof restPlotOptions.x === "object" ? ((restPlotOptions.x as Record<string, unknown>).tickRotate as number | undefined) ?? 0 : 0;
          const orderedXValues = Array.from(new Set(xRawValues)).sort((a, b) => (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0));
          sampledXTicks = sampleOrdinalTicks(orderedXValues, plotSize.width - dynamicMarginLeft, getOrdinalTickSpacing(orderedXValues.map(String), xTickRotateForSampling));
        }
        const resolvedXWithTicks = sampledXTicks
          ? { ...(resolvedXAxisOptions && typeof resolvedXAxisOptions === "object" ? (resolvedXAxisOptions as Record<string, unknown>) : {}), ticks: sampledXTicks }
          : resolvedXAxisOptions;

        const finalPlotOptions = { ...restPlotOptions, ...(resolvedXWithTicks ? { x: resolvedXWithTicks } : {}), ...(resolvedYAxisOptions ? { y: resolvedYAxisOptions } : {}) };

        const xTickRotate = restPlotOptions.x && typeof restPlotOptions.x === "object" ? ((restPlotOptions.x as Record<string, unknown>).tickRotate as number | undefined) ?? 0 : 0;
        const fxTickRotate = restPlotOptions.fx && typeof restPlotOptions.fx === "object" ? ((restPlotOptions.fx as Record<string, unknown>).tickRotate as number | undefined) ?? 0 : 0;
        const xUniqueLabels = xColumn && !xIsTemporal ? Array.from(new Set(plotData.map((row) => String((row as Record<string, unknown>)[xColumn])))) : [];
        const fxUniqueLabels = facetColumn ? Array.from(new Set(data.map((row) => String((row as Record<string, unknown>)[facetColumn])))) : [];
        const dynamicMarginBottom = variantId === "grid-cartogram" || variantId === "grid" ? 12 : Math.max(getMarginBottomForLabels(xUniqueLabels, xTickRotate), getMarginBottomForLabels(fxUniqueLabels, fxTickRotate));

        const scaleColumns: PlotScaleColumns = {
          x: variantId === "grouped-bar" ? colorColumn : xColumn,
          y: variantId === "faceted-dodge" ? xColumn : yColumn,
          fx: facetColumn,
          color: colorColumn,
          r: sizeColumn,
        };
        const columnTypes: PlotColumnTypes = Object.fromEntries(columns.map((c) => [c.name, c.type]));
        const { value: chart, warnings: plotWarnings } = capturePlotWarnings(() => Plot.plot({
          width: plotSize.width,
          height: plotSize.height,
          marginLeft: dynamicMarginLeft,
          marginBottom: dynamicMarginBottom,
          marks,
          grid: showGrid,
          ...(variantId === "faceted-dodge" ? { fx: restPlotOptions.fx && typeof restPlotOptions.fx === "object" ? { label: null, ...(restPlotOptions.fx as Record<string, unknown>) } : { label: null } } : {}),
          ...(resolvedColorOptions ? { color: resolvedColorOptions } : {}),
          ...finalPlotOptions,
          style: { fontSize: chartTheme.fontSize.base, background: "transparent" },
        } as PlotModule.PlotOptions));

        if (!cancelled) {
          let html = geospatialVariant ? alignSvgTopLeft(chart.outerHTML) : chart.outerHTML;
          html = stripPlotWarningGlyph(normalizeSvgImageHref(html));
          if (showColorLegend && !variantColorOptions) html = compactSwatchLegendMarkup(html);
          if (spikeMapVariant) html = injectSvgStyle(html, "transform: translateX(-28px);");
          setChartMarkup(html);
          setChartFailure(null);
          setChartEmpty(false);
          setChartWarnings(describePlotWarnings(plotWarnings, scaleColumns, columnTypes));
        }
        chart.remove();
      } catch (err) {
        if (!cancelled) {
          setChartMarkup("");
          setChartEmpty(false);
          setChartWarnings([]);
          setChartFailure(err instanceof ChartSetupError
            ? { type: "setup", code: err.code, message: err.message }
            : { type: "runtime", human: humanizeError(err, { nodeType: "chart" }) });
        }
      }
    }

    void renderChart();
    return () => { cancelled = true; };
  }, [plotData, chartType, colorColumn, customEnabled, facetColumn, labelColumn, lengthColumn, sizeColumn, xColumn, x2Column, yColumn, y2Column, data, columns, geometryColumn, normalizedBeeswarmAnchor, plotSize.height, plotSize.width, selectedCatalogEntry, hideLegend]);

  const numericCols = columns.filter((c) => isNumericType(c.type));
  const allCols = columns;
  const chartReady = isChartReady(config, selectedCatalogEntry);
  const previewReady = customEnabled ? Boolean((customCode ?? "").trim()) : chartReady;
  const setupMessage = getChartSetupMessage(config, selectedCatalogEntry);
  const isChoropleth = selectedCatalogEntry?.id === "world-choropleth";
  const isBubbleMap = selectedCatalogEntry?.id === "dot-map";
  const isSpikeMap = selectedCatalogEntry?.id === "spike-map";
  const isGeospatialChart = isChoropleth || isBubbleMap || isSpikeMap || selectedCatalogEntry?.id === "arc-map";
  const geoIssue = chartFailure?.type === "setup" && chartFailure.code === "no-valid-geometries" ? chartFailure.message : "";
  const geoGuidance = (isChoropleth || isBubbleMap || isSpikeMap)
    ? (data.length > 0 && !geometryColumn ? t("charts.states.geoGuidance") : geoIssue)
    : "";
  const emptySourceMessage = !upstreamNode ? t("charts.states.noSource") : !upstreamNode.result ? t("charts.states.notRun") : t("charts.states.noRows");
  const plottedColumns = Array.from(new Set([xColumn, yColumn, x2Column, y2Column, colorColumn, sizeColumn, lengthColumn, labelColumn, facetColumn].filter((c): c is string => Boolean(c))));

  // ── Code chart (drawn in the sandbox; its texts arrive as plain strings) ──
  const isCodeChart = Boolean(customEnabled && savedCode !== undefined && data.length > 0);
  const codeFrame = isCodeChart && codeState.phase === "drawn" ? codeState.frame : {};

  // ── Texts of the frame: a field the person filled always wins over the code ──
  const configTitle = config.title?.trim() || undefined;
  const resolvedTitle = configTitle || codeFrame.title || undefined;
  const resolvedSubtitle = storedSubtitle || codeFrame.subtitle || undefined;
  const resolvedDescription = config.caption?.trim() || codeFrame.caption || undefined;
  const captionId = `vt-chart-caption-text-${node.id}`;
  const describedBy = resolvedDescription ? captionId : undefined;
  const upstreamTotalRows = upstreamNode?.result?.totalRows;
  const rowLimitNote = typeof upstreamTotalRows === "number" && data.length > 0 && upstreamTotalRows > data.length
    ? t("charts.frame.rowLimit", { shown: data.length, total: upstreamTotalRows })
    : undefined;

  const chartDescription = customEnabled
    ? (resolvedTitle ? t("charts.chart.descriptionCustomTitled", { title: resolvedTitle }) : t("charts.chart.descriptionCustom"))
    : (resolvedTitle
      ? t("charts.chart.descriptionTitled", { title: resolvedTitle, type: selectedCatalogEntry?.label ?? t("charts.chart.typeFallback"), columns: plottedColumns.join(", ") })
      : t("charts.chart.description", { type: selectedCatalogEntry?.label ?? t("charts.chart.typeFallback"), columns: plottedColumns.join(", ") }));

  const updateChartConfig = (patch: Partial<ChartConfig>) => {
    const nextConfig = { ...config, ...patch } as ChartConfig;
    const incompatiblePatch = getCompatibleConfigPatch(nextConfig);
    updateNodeConfig(node.id, { ...patch, ...incompatiblePatch } as Partial<ChartConfig>);
  };

  const rerunCodeChart = () => setRunToken((token) => token + 1);

  // «Ejecutar» always saves the code and turns code mode on; the catalog chart comes back only with its own button.
  const applyCustomDraft = () => {
    if (!customDraft.trim()) return;
    clearChartRunMarker(node.id);
    updateNodeConfig(node.id, { customCode: customDraft, customEnabled: true, customBaseChartId: selectedCatalogEntry?.id ?? customBaseChartId ?? chartCatalogId } as Partial<ChartConfig>);
    rerunCodeChart();
  };

  const switchToCatalogChart = () => {
    updateNodeConfig(node.id, { customEnabled: false } as Partial<ChartConfig>);
  };

  const updateChartField = (field: keyof Pick<ChartConfig, "xColumn" | "yColumn" | "x2Column" | "y2Column" | "colorColumn" | "sizeColumn" | "lengthColumn" | "labelColumn" | "facetColumn">, value: string) => {
    updateChartConfig({ [field]: value || undefined } as Partial<ChartConfig>);
  };

  const fieldClass = "mt-0.5 w-full rounded border border-border-strong bg-white px-1.5 py-1 text-[11px] text-ink";
  const labelClass = "text-[10px] font-medium uppercase text-ink-muted";
  const sectionHeadingClass = "text-[10px] font-bold uppercase tracking-wider text-ink-muted";
  const navButtonClass = "flex-1 rounded border border-border-strong py-1 text-[10px] text-ink-muted hover:bg-slate-50";
  const tabId = (tab: TabId) => `vt-chart-tab-${node.id}-${tab}`;
  const panelId = (tab: TabId) => `vt-chart-panel-${node.id}-${tab}`;
  const tabLabels: Record<TabId, string> = { type: t("charts.tabs.type"), data: t("charts.tabs.data"), options: t("charts.tabs.options"), customs: t("charts.tabs.customs") };
  const TABS: TabId[] = ["type", "data", "options", "customs"];

  const onTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, tab: TabId) => {
    const index = TABS.indexOf(tab);
    let nextIndex = -1;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % TABS.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = TABS.length - 1;
    if (nextIndex < 0) return;
    event.preventDefault();
    event.stopPropagation();
    setActiveTab(TABS[nextIndex]);
    document.getElementById(tabId(TABS[nextIndex]))?.focus();
  };

  const renderEncodingField = (field: ChartFieldKey) => {
    const requirement = getFieldRequirement(selectedCatalogEntry, config.chartType, field);
    if (!requirement) return null;
    const fieldToConfig: Record<ChartFieldKey, keyof ChartConfig> = { x: "xColumn", y: "yColumn", x2: "x2Column", y2: "y2Column", color: "colorColumn", size: "sizeColumn", length: "lengthColumn", label: "labelColumn", facet: "facetColumn" };
    const configKey = fieldToConfig[field];
    const value = config[configKey] as string | undefined;
    const options = getColumnOptions(field, selectedCatalogEntry, config.chartType, allCols, numericCols);
    const selectId = `vt-chart-field-${node.id}-${field}`;
    return (
      <div key={field}>
        <label htmlFor={selectId} className={labelClass}>{getFieldLabel(field, selectedCatalogEntry, config.chartType)}</label>
        <select id={selectId} value={value || ""} onChange={(e) => updateChartField(configKey as Parameters<typeof updateChartField>[0], e.target.value)} className={fieldClass}>
          <option value="">{requirement === "required" ? t("charts.data.selectPlaceholderRequired") : t("charts.data.selectPlaceholderOptional")}</option>
          {options.map((col) => <option key={col.name} value={col.name}>{col.name}</option>)}
        </select>
      </div>
    );
  };

  const presentationEmptyState = (title: string, description: string, tone: "neutral" | "error" = "neutral", action?: React.ReactNode) => (
    <div className={`flex h-full min-h-[220px] items-center justify-center rounded-2xl px-6 text-center ${tone === "error" ? "border border-red-100 bg-red-50/80" : "border border-slate-100 bg-slate-50/70"}`}>
      <div className="max-w-xs space-y-2">
        <div className={`text-sm font-semibold ${tone === "error" ? "text-danger-ink" : "text-ink-secondary"}`}>{title}</div>
        <div className={`text-xs leading-relaxed ${tone === "error" ? "text-danger-ink" : "text-ink-muted"}`}>{description}</div>
        {action}
      </div>
    </div>
  );

  const failureMessage = chartFailure ? (chartFailure.type === "setup" ? chartFailure.message : chartFailure.human.title) : "";

  const chartSurface = (className: string) => (
    <div role="img" aria-label={chartDescription} aria-describedby={describedBy} className={className} dangerouslySetInnerHTML={{ __html: chartMarkup }} />
  );

  const codeFailure = isCodeChart && codeState.phase === "error" ? describeCodeChartError(codeState.error) : null;
  const displayedWarnings = isCodeChart ? (codeState.phase === "drawn" ? describePlotWarnings(codeState.warnings) : []) : chartWarnings;
  const secondaryButtonClass = "rounded-md border border-border-strong bg-white px-3 py-1 text-[11px] font-medium text-ink hover:bg-gray-50";

  const pausedBlock = (
    <div className="flex h-full min-h-40 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border-strong bg-gray-50/60 px-4 py-3 text-center text-xs text-ink-secondary">
      <p>{t("charts.code.paused")}</p>
      <button type="button" onClick={rerunCodeChart} className={secondaryButtonClass}>{t("charts.code.drawAgain")}</button>
    </div>
  );
  const retryButton = codeFailure?.retry ? (
    <button type="button" onClick={rerunCodeChart} className={secondaryButtonClass}>{t("charts.code.retry")}</button>
  ) : null;

  const codeChartView = (surfaceClassName: string, renderFailure: (failure: CodeChartFailure) => React.ReactNode) => (
    <div className="relative h-full min-h-40">
      <CodeChartSurface
        nodeId={node.id}
        code={savedCode ?? ""}
        rows={data}
        columns={columns}
        totalRows={upstreamNode?.result?.totalRows ?? data.length}
        legend={legendMode}
        title={chartDescription}
        describedBy={describedBy}
        className={`${surfaceClassName} ${codeState.phase === "drawn" ? "" : "invisible"}`}
        runToken={runToken}
        onState={setCodeState}
      />
      {codeState.phase === "loading" && (
        <div aria-busy="true" className="absolute inset-0 flex items-center justify-center text-[11px] text-ink-muted">{t("charts.chart.drawing")}</div>
      )}
      {codeState.phase === "restarting" && (
        <div aria-busy="true" className="absolute inset-0 flex items-center justify-center px-4 text-center text-[11px] text-ink-muted">{t("charts.code.restarting")}</div>
      )}
      {codeState.phase === "paused" && <div className="absolute inset-0">{pausedBlock}</div>}
      {codeFailure && <div className="absolute inset-0 overflow-auto">{renderFailure(codeFailure)}</div>}
    </div>
  );

  if (presentationMode) {
    return (
      <ChartFrame
        variant="presentation"
        // The step header already shows the config's title: the frame draws only a title that comes from the code.
        title={configTitle ? undefined : resolvedTitle}
        subtitle={resolvedSubtitle}
        description={resolvedDescription}
        descriptionId={captionId}
        note={rowLimitNote}
      >
        <div ref={previewRef} className="flex-1 min-h-[220px] min-w-0">
          {data.length === 0 ? presentationEmptyState(t("charts.states.presentationNoSource"), t("charts.states.presentationNoSourceDescription"))
            : !isCodeChart && geoGuidance ? presentationEmptyState(t("charts.states.presentationGeo"), t("charts.states.presentationGeoDescription"))
            : !previewReady ? presentationEmptyState(t("charts.states.presentationNotConfigured"), t("charts.states.presentationNotConfiguredDescription"))
            : isCodeChart ? codeChartView("block h-full min-h-[220px] w-full rounded-xl border border-slate-100 bg-white shadow-sm", (failure) => presentationEmptyState(t("charts.states.presentationUnavailable"), failure.title, "error", retryButton))
            : chartFailure ? presentationEmptyState(t("charts.states.presentationUnavailable"), failureMessage, "error")
            : chartEmpty ? presentationEmptyState(t("charts.states.presentationUnavailable"), t("charts.states.presentationNoMarksDescription"))
            : chartSurface("chart-container h-full min-h-[220px] rounded-xl border border-slate-100 bg-white p-4 shadow-sm")}
        </div>
      </ChartFrame>
    );
  }

  const editorId = `vt-chart-code-${node.id}`;
  const codeStatus = !customEnabled
    ? t("charts.code.statusInactive")
    : customDraft === (customCode ?? "") ? t("charts.code.statusActive") : t("charts.code.statusDirty");
  const codeModeNotice = customEnabled ? (
    <div className="space-y-1 rounded-md border border-border-strong bg-accent-soft px-2 py-1.5 text-[11px] leading-snug text-ink-secondary">
      <p>{t("charts.code.modeNotice")}</p>
      <button type="button" onClick={switchToCatalogChart} className="font-medium text-accent-ink hover:underline">{t("charts.code.useCatalog")}</button>
    </div>
  ) : null;

  const statePill = (message: string) => (
    <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-border-strong bg-gray-50/60 px-4">
      <div className="inline-flex items-center gap-2 rounded-full border border-gray-200 bg-white/90 px-3 py-1.5 text-[11px] font-medium text-ink-muted shadow-sm">
        <LuChartColumnBig className="h-4 w-4 shrink-0" aria-hidden="true" /><span>{message}</span>
      </div>
    </div>
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-0 overflow-hidden no-drag" style={{ minWidth: 0 }}>
      <div className="flex flex-1 min-h-0 gap-2 overflow-hidden">
        {/* Sidebar */}
        <div className={`flex min-h-0 flex-shrink-0 flex-col overflow-hidden transition-[width,opacity,margin] duration-200 ease-out ${isSidebarCollapsed ? "w-9 border-r border-gray-100 pr-0 opacity-100" : "w-64 border-r border-gray-100 pr-2 opacity-100"}`}>
          <div className="border-b border-gray-100 px-2 pb-2 pt-1">
            <div className="flex items-center justify-between gap-2">
              {!isSidebarCollapsed && (
                <div role="tablist" aria-label={t("charts.tabs.listLabel")} className="flex min-w-0 flex-nowrap items-center gap-0.5 overflow-x-auto whitespace-nowrap">
                  {TABS.map((tab) => (
                    <button key={tab} id={tabId(tab)} type="button" role="tab" aria-selected={activeTab === tab} aria-controls={activeTab === tab ? panelId(tab) : undefined} tabIndex={activeTab === tab ? 0 : -1} onKeyDown={(event) => onTabKeyDown(event, tab)} onClick={() => { setActiveTab(tab); setIsSidebarCollapsed(false); }} className={`shrink-0 rounded-md px-1.5 py-1 text-[11px] font-medium transition-colors ${activeTab === tab ? "bg-accent-soft text-accent-strong-hover" : "text-ink-muted hover:bg-gray-50 hover:text-ink"}`}>
                      {tabLabels[tab]}
                    </button>
                  ))}
                </div>
              )}
              <Tooltip label={isSidebarCollapsed ? t("charts.sidebar.show") : t("charts.sidebar.hide")}>
                <button type="button" aria-expanded={!isSidebarCollapsed} onClick={() => setIsSidebarCollapsed((c) => !c)} className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-border-strong text-ink-muted transition-colors hover:bg-gray-50 hover:text-ink">
                  {isSidebarCollapsed ? <FiChevronsRight className="h-3.5 w-3.5" aria-hidden="true" /> : <FiChevronsLeft className="h-3.5 w-3.5" aria-hidden="true" />}
                </button>
              </Tooltip>
            </div>
          </div>

          {!isSidebarCollapsed && (
            <div className="subtle-scrollbar min-h-0 flex-1 overflow-y-auto pr-1 pt-2">
              <div className="space-y-2 pb-1">
                {activeTab === "type" && (
                  <div role="tabpanel" id={panelId("type")} aria-labelledby={tabId("type")} className="space-y-2">
                    {codeModeNotice}
                    {CHART_GALLERY_SECTIONS.map((section) => {
                      const types = CHART_CATALOG.filter((entry) => entry.section === section);
                      if (types.length === 0) return null;
                      return (
                        <div key={section}>
                          <div className={`mb-1 ${sectionHeadingClass}`}>{getChartSectionLabel(section)}</div>
                          <div className="grid grid-cols-3 gap-1">
                            {types.map((entry) => (
                              <ChartTypeButton key={entry.id} entry={entry} isSelected={selectedCatalogEntry?.id === entry.id} onSelect={() => { if (!entry.supported || !entry.chartType) return; updateChartConfig({ chartCatalogId: entry.id, chartType: entry.chartType, ...(customEnabled ? { customEnabled: false } : {}) } as Partial<ChartConfig>); }} />
                            ))}
                          </div>
                        </div>
                      );
                    })}
                    <button type="button" className="w-full pt-1 text-center text-[11px] text-accent-ink hover:underline" onClick={() => setActiveTab("data")}>{t("charts.type.nextData")}</button>
                  </div>
                )}

                {activeTab === "data" && (
                  <div role="tabpanel" id={panelId("data")} aria-labelledby={tabId("data")} className="space-y-2">
                    {codeModeNotice}
                    <div className={sectionHeadingClass}>{t("charts.data.heading")}</div>
                    {getFieldOrder(selectedCatalogEntry, config.chartType).map(renderEncodingField)}
                    {selectedCatalogEntry?.id === "beeswarm" && (
                      <div>
                        <label htmlFor={`vt-chart-anchor-${node.id}`} className={labelClass}>{t("charts.data.anchor")}</label>
                        <select id={`vt-chart-anchor-${node.id}`} value={normalizedBeeswarmAnchor} onChange={(e) => updateChartConfig({ beeswarmAnchor: e.target.value as "top" | "middle" | "bottom" } as Partial<ChartConfig>)} className={fieldClass}>
                          <option value="top">{t("charts.data.anchorTop")}</option>
                          <option value="middle">{t("charts.data.anchorMiddle")}</option>
                          <option value="bottom">{t("charts.data.anchorBottom")}</option>
                        </select>
                      </div>
                    )}
                    <div className="flex gap-1 pt-1">
                      <button type="button" onClick={() => setActiveTab("type")} className={navButtonClass}>{t("charts.data.backType")}</button>
                      <button type="button" onClick={() => setActiveTab("options")} className={navButtonClass}>{t("charts.data.nextOptions")}</button>
                    </div>
                  </div>
                )}

                {activeTab === "options" && (
                  <div role="tabpanel" id={panelId("options")} aria-labelledby={tabId("options")} className="space-y-2">
                    <div className={sectionHeadingClass}>{t("charts.options.heading")}</div>
                    {customEnabled && <p className="text-[10px] leading-snug text-ink-muted">{t("charts.options.fromCodeHint")}</p>}
                    <div>
                      <label htmlFor={`vt-chart-title-${node.id}`} className={labelClass}>{t("charts.options.title")}</label>
                      <input id={`vt-chart-title-${node.id}`} type="text" placeholder={codeFrame.title || t("charts.options.titlePlaceholder")} value={config.title || ""} onChange={(e) => updateNodeConfig(node.id, { title: e.target.value.trim() ? e.target.value : undefined } as Partial<ChartConfig>)} className={`${fieldClass} placeholder:text-ink-subtle`} />
                    </div>
                    <div>
                      <label htmlFor={`vt-chart-subtitle-${node.id}`} className={labelClass}>{t("charts.options.subtitle")}</label>
                      <input id={`vt-chart-subtitle-${node.id}`} type="text" placeholder={codeFrame.subtitle || t("charts.options.subtitlePlaceholder")} value={storedSubtitle ?? ""} onChange={(e) => updateNodeConfig(node.id, chartExtrasPatch({ subtitle: e.target.value }))} className={`${fieldClass} placeholder:text-ink-subtle`} />
                    </div>
                    <div>
                      <label htmlFor={`vt-chart-legend-${node.id}`} className={labelClass}>{t("charts.options.legend")}</label>
                      <select id={`vt-chart-legend-${node.id}`} value={legendMode} onChange={(e) => updateNodeConfig(node.id, chartExtrasPatch({ legend: e.target.value === "hidden" ? "hidden" : "auto" }))} className={fieldClass}>
                        <option value="auto">{t("charts.options.legendAuto")}</option>
                        <option value="hidden">{t("charts.options.legendHidden")}</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor={`vt-chart-caption-${node.id}`} className={labelClass}>{t("charts.options.caption")}</label>
                      <textarea id={`vt-chart-caption-${node.id}`} rows={3} aria-describedby={`vt-chart-caption-help-${node.id}`} placeholder={codeFrame.caption || t("charts.options.captionPlaceholder")} value={config.caption || ""} onChange={(e) => updateNodeConfig(node.id, { caption: e.target.value.trim() ? e.target.value : undefined } as Partial<ChartConfig>)} className={`${fieldClass} resize-y leading-snug placeholder:text-ink-subtle`} />
                      <p id={`vt-chart-caption-help-${node.id}`} className="mt-0.5 text-[10px] leading-snug text-ink-muted">{t("charts.options.captionHelp")}</p>
                    </div>
                    <button type="button" onClick={() => setActiveTab("data")} className={`mt-1 w-full ${navButtonClass}`}>{t("charts.options.backData")}</button>
                  </div>
                )}

                {activeTab === "customs" && (
                  <div role="tabpanel" id={panelId("customs")} aria-labelledby={tabId("customs")} className="space-y-2">
                    <div className={sectionHeadingClass}>{t("charts.code.heading")}</div>
                    <div>
                      <label htmlFor={editorId} className={labelClass}>{t("charts.code.editorLabel")}</label>
                      <textarea
                        id={editorId}
                        ref={customEditorRef}
                        aria-describedby={`${editorId}-help ${editorId}-status`}
                        value={customDraft}
                        onChange={(e) => { setCustomDraft(e.target.value); syncCustomEditorHeight(); }}
                        onKeyDown={(e) => {
                          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                            e.preventDefault();
                            applyCustomDraft();
                          }
                        }}
                        spellCheck={false}
                        wrap="off"
                        className="mt-0.5 min-h-[260px] w-full resize-none overflow-x-auto overflow-y-hidden whitespace-pre rounded-md border border-border-strong bg-white px-2 py-2 font-mono text-[11px] leading-5 text-ink-secondary"
                      />
                    </div>
                    <p id={`${editorId}-help`} className="text-[10px] leading-snug text-ink-muted">{t("charts.code.help")}</p>
                    <p id={`${editorId}-status`} className="text-[10px] font-medium leading-snug text-ink-secondary">{codeStatus}</p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={applyCustomDraft}
                        disabled={!customDraft.trim()}
                        className="inline-flex items-center gap-1 rounded-md bg-accent-strong px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-strong-hover disabled:opacity-50"
                      >
                        <FiPlay className="h-3 w-3" aria-hidden="true" />{t("charts.code.run")}
                      </button>
                      <span className="text-[10px] text-ink-muted">{runShortcut}</span>
                    </div>
                    {customEnabled && (
                      <button type="button" onClick={switchToCatalogChart} className={`w-full ${navButtonClass}`}>{t("charts.code.useCatalog")}</button>
                    )}
                    <div className="flex gap-1 pt-1">
                      <button type="button" onClick={() => setActiveTab("options")} className={navButtonClass}>{t("charts.code.backOptions")}</button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Chart preview */}
        <div className="flex-1 min-w-0 min-h-0">
          <ChartFrame variant="editor" title={resolvedTitle} subtitle={resolvedSubtitle} description={resolvedDescription} descriptionId={captionId} note={rowLimitNote}>
            {displayedWarnings.length > 0 && (
              <div role="status" className="chart-warning flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] leading-snug text-amber-900">
                <FiAlertTriangle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-warning-ink" />
                <div className="min-w-0">
                  <p className="font-semibold">{t("charts.warnings.title")}</p>
                  <ul className="list-none space-y-1">
                    {displayedWarnings.map((warning) => (
                      <li key={`${warning.kind}:${warning.column ?? warning.details ?? ""}`}>
                        {warning.message}
                        {warning.details && (
                          <details className="mt-0.5">
                            <summary className="cursor-pointer">{t("charts.warnings.detailsLabel")}</summary>
                            <pre className="whitespace-pre-wrap break-words font-mono text-[10px]">{warning.details}</pre>
                          </details>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
            <div ref={previewRef} className="flex-1 min-h-0">
              {data.length === 0 ? (
                statePill(emptySourceMessage)
              ) : !isCodeChart && geoGuidance ? (
                statePill(geoGuidance)
              ) : !previewReady ? (
                statePill(setupMessage)
              ) : isCodeChart ? (
                codeChartView("block h-full min-h-40 w-full rounded-lg border-0 bg-white", (failure) => (
                  <div role="alert" className="flex min-h-40 flex-col items-start justify-center gap-1 rounded-lg border border-dashed border-red-200 bg-red-50 px-4 py-3 text-xs text-danger-ink">
                    <p className="font-semibold">{failure.title}</p>
                    {/* The engine's message, as React text: whoever writes the code needs it. */}
                    {failure.message && <p className="max-w-full whitespace-pre-wrap break-words font-mono text-[11px]">{failure.message}</p>}
                    {failure.line !== undefined && <p>{t("charts.errors.codeLine", { line: failure.line })}</p>}
                    {retryButton}
                  </div>
                ))
              ) : chartFailure ? (
                <div role="alert" className="flex min-h-40 flex-col items-start justify-center gap-1 rounded-lg border border-dashed border-red-200 bg-red-50 px-4 py-3 text-xs text-danger-ink">
                  <p className="font-semibold">{chartFailure.type === "setup" ? chartFailure.message : chartFailure.human.title}</p>
                  {chartFailure.type === "runtime" && (
                    <>
                      {chartFailure.human.detail && <p>{chartFailure.human.detail}</p>}
                      <p>{chartFailure.human.hint ?? t("charts.errors.renderHint")}</p>
                      {chartFailure.human.raw && (
                        <details>
                          <summary className="cursor-pointer">{t("charts.errors.details")}</summary>
                          <pre className="whitespace-pre-wrap break-words font-mono text-[10px]">{chartFailure.human.raw}</pre>
                        </details>
                      )}
                    </>
                  )}
                </div>
              ) : chartEmpty ? (
                statePill(t("charts.states.noMarks"))
              ) : !chartMarkup ? (
                <div aria-busy="true" className="flex h-40 items-center justify-center text-[11px] text-ink-muted">{t("charts.chart.drawing")}</div>
              ) : (
                chartSurface(`chart-container h-full overflow-hidden rounded-lg bg-white ${isGeospatialChart ? "p-0" : "p-2"}`)
              )}
            </div>
          </ChartFrame>
        </div>
      </div>
    </div>
  );
}

/** `message` is the engine's own text (syntax and runtime errors only); the editor shows it, presentation does not. */
type CodeChartFailure = { title: string; message?: string; line?: number; retry?: boolean };

/**
 * Spanish texts for an error reported by the sandbox. Syntax and runtime errors carry the engine's message (the
 * person writing the code needs it); the other kinds show only their title, never the sandbox's internal text.
 */
function describeCodeChartError(error: CodeChartError): CodeChartFailure {
  const message = error.message || undefined;
  switch (error.kind) {
    case "syntax":
      return { title: t("charts.errors.codeSyntax"), message, line: error.line };
    case "runtime":
      return { title: t("charts.errors.codeRuntime"), message, line: error.line };
    case "no-element":
      return { title: t("charts.errors.customBadReturn") };
    case "retired-helper":
      return { title: t("charts.errors.codeRetiredHelper", { name: error.name ?? "" }) };
    case "environment":
      return { title: t("charts.errors.codeEnvironment"), retry: true };
    case "timeout":
      return { title: t("charts.errors.codeTimeout"), retry: true };
    case "data":
      return { title: t("charts.errors.codeData") };
  }
}

/** Starter recipe in the catalog's form; column names are written with JSON.stringify, never raw. */
function buildCustomStarterCode(
  fields: Pick<ChartConfig, "xColumn" | "yColumn" | "sizeColumn" | "lengthColumn">,
  columns: ColumnInfo[]
): string {
  const categoryColumn = fields.xColumn ?? columns[0]?.name ?? "categoria";
  const numericColumn = fields.yColumn ?? fields.sizeColumn ?? fields.lengthColumn ?? columns.find((c) => isNumericType(c.type))?.name ?? columns[1]?.name ?? "valor";
  const reducer = numericColumn.match(/price|cost|rate|ratio|score|avg|mean/i) ? "mean" : "sum";
  return [
    `// ${t("charts.code.starterLine1")}`,
    `// ${t("charts.code.starterLine2")}`,
    `// ${t("charts.code.starterLine3")}`,
    "function (datos, width, height) {",
    "  return Plot.plot({",
    "    style: ESTILO,",
    "    width,",
    "    height,",
    "    marginTop: 10, marginRight: 12, marginBottom: 46, marginLeft: 58,",
    "    y: { grid: true },",
    "    marks: [",
    "      Plot.ruleY([0], { stroke: T.gris.regla }),",
    `      Plot.barY(datos, Plot.groupX({ y: ${JSON.stringify(reducer)} }, { x: ${JSON.stringify(categoryColumn)}, y: ${JSON.stringify(numericColumn)}, fill: T.rojo })),`,
    "    ],",
    "  })",
    "}",
  ].join("\n");
}
