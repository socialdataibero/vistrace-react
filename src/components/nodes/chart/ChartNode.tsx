"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type * as PlotModule from "@observablehq/plot";
import { FiAlertTriangle, FiChevronsLeft, FiChevronsRight } from "react-icons/fi";
import { LuChartColumnBig } from "react-icons/lu";
import { DAGNode } from "@/engine/types";
import { ChartConfig, ChartType } from "@/types/nodes";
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
import { getColumnOptions, getFieldOrder, getIncompatibleChartConfigPatch, keepSelectableDefaults } from "@/lib/chartFields";
import { chartIconRegistry } from "@/components/charts/picker/chart-icons-filled";
import { findGeometryColumn } from "@/lib/geospatial";
import { inferChartConfigDefaults } from "@/lib/aiChartDefaults";
import {
  computeCategoricalYMargin,
  computeMaxGroupSum,
  computePlotSize,
  computeYMargin,
  getCompactAxisMargin,
  getMarginBottomForLabels,
  getOrdinalTickSpacing,
  sampleOrdinalTicks,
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
  columnHasNoValues,
} from "./chartUtils";
import { chartTheme } from "./chartTheme";
import { clearChartRunMarker, type CodeChartState } from "./sandbox/CodeChartSurface";
import CodeChartView from "./CodeChartView";
import CodeChartStep from "./CodeChartStep";
import ChartCodePanel, { type ChartCodePanelView } from "./ChartCodePanel";
import ChartSettingsFields from "./ChartSettingsFields";
import { readChartSettings, type ChartConfigWithSettings, type ChartSettings } from "./chartSettings";
import { generateChartCode, generateChartProgram, type ChartCodeResult } from "./program/generate";
import { renderDirectChart } from "./program/renderDirectChart";
import { prepareRows, temporalTextForSavedCode } from "./sandbox/sandboxProtocol";
import { isCodeChartNode } from "@/lib/nodeKinds";

// ── Chart builders (the 7 computed types, pie and arc; the 19 direct types go through the generator) ─────────
import {
  buildWaffleChart,
  buildWaterfallChart,
} from "./chartTypes/BarCharts";
import {
  buildTreemap,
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

/** Bar charts that sum their values on Y (the horizontal one sums on X). */
const BAR_VALUE_ON_Y = new Set<string>(["vertical-bar", "grouped-bar", "stacked-bar"]);
const TEMPORAL_X_VARIANTS = ["line-chart", "line", "multi-series-line", "area-chart", "area", "temporal-histogram", "scatterplot", "color-scatterplot", "scatter", "bubble-chart"];
// Variants whose x axis is a band/point scale: crowded labels are thinned out for these.
const ORDINAL_X_VARIANTS = ["vertical-bar", "bar", "barY", "stacked-bar", "dot-comparison", "dot", "box-plot", "box", "waffle-chart", "waterfall-chart", "heatmap"];
const FLEXIBLE_X_VARIANTS = ["line-chart", "line", "multi-series-line", "area-chart", "area", "temporal-histogram", "scatterplot", "color-scatterplot", "scatter", "bubble-chart"];

// ── Main component ────────────────────────────────────────────────────────────

/**
 * A «Crear gráfica desde código» step (a chart node with `variant: "code"`) has its own component. No hooks here:
 * a node may change kind on undo or redo, and each kind keeps its own hooks.
 */
export default function ChartNodeBody({ node, presentationMode = false }: Props) {
  if (isCodeChartNode(node)) return <CodeChartStep node={node} presentationMode={presentationMode} />;
  return <CatalogChartBody node={node} presentationMode={presentationMode} />;
}

/** The «Código» text while its tab is closed: nothing is generated. */
const CODE_NOT_GENERATED: ChartCodeResult = { kind: "not-ready" };

function CatalogChartBody({ node, presentationMode = false }: Props) {
  const config = node.config as ChartConfig;
  const { chartType, chartCatalogId, xColumn, yColumn, x2Column, y2Column, colorColumn, sizeColumn, lengthColumn, labelColumn, facetColumn, beeswarmAnchor, customCode, customEnabled, customBaseChartId } = config;
  const normalizedBeeswarmAnchor = beeswarmAnchor ?? "middle";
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
  const [activeTab, setActiveTab] = useState<TabId>("type");
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  const selectedCatalogEntry = useMemo(() => getChartCatalogEntry(chartCatalogId, chartType), [chartCatalogId, chartType]);
  const getCompatibleConfigPatch = React.useCallback((targetConfig: ChartConfig) => {
    const nextEntry = getChartCatalogEntry(targetConfig.chartCatalogId, targetConfig.chartType);
    return getIncompatibleChartConfigPatch(targetConfig, nextEntry, columns);
  }, [columns]);

  const savedCode = customCode && customCode.trim() ? customCode : undefined;
  const storedSettings = (config as ChartConfigWithSettings).chartSettings;
  const settings = useMemo<ChartSettings>(() => readChartSettings({ chartSettings: storedSettings }), [storedSettings]);
  const settingsKey = JSON.stringify(settings);
  // The generator reads only the type, the fields, the anchor, the settings and the column names and types, never the rows.
  const programResult = useMemo(
    () => generateChartProgram({
      config: { chartType, chartCatalogId, xColumn, yColumn, x2Column, y2Column, colorColumn, sizeColumn, lengthColumn, labelColumn, facetColumn, beeswarmAnchor } as ChartConfig,
      columns,
      settings: JSON.parse(settingsKey) as ChartSettings,
    }),
    [chartType, chartCatalogId, xColumn, yColumn, x2Column, y2Column, colorColumn, sizeColumn, lengthColumn, labelColumn, facetColumn, beeswarmAnchor, settingsKey, columns]
  );
  const preparedRows = useMemo(() => prepareRows(data as Record<string, unknown>[], columns, { temporalText: "canonical" }), [data, columns]);
  // The «Código» text is needed only while its tab is open (the draft, «Ejecutar» and the panel all live there): with
  // the tab closed, or in presentation mode, neither the text nor its copy of the rows is made.
  const codeWanted = activeTab === "customs" && !presentationMode;
  // The rows as the sandbox gives them to every code chart: the printed code is written for these.
  const lenientRows = useMemo(() => (codeWanted ? prepareRows(data as Record<string, unknown>[], columns) : null), [codeWanted, data, columns]);
  // The «Código» text: its numbers come from the rows the page draws, never from the size, so resizing does not change it.
  const codeResult = useMemo<ChartCodeResult>(
    () => lenientRows === null ? CODE_NOT_GENERATED : generateChartCode({
      config: { chartType, chartCatalogId, xColumn, yColumn, x2Column, y2Column, colorColumn, sizeColumn, lengthColumn, labelColumn, facetColumn, beeswarmAnchor } as ChartConfig,
      columns,
      settings: JSON.parse(settingsKey) as ChartSettings,
      rows: { canonical: preparedRows, lenient: lenientRows },
    }),
    [chartType, chartCatalogId, xColumn, yColumn, x2Column, y2Column, colorColumn, sizeColumn, lengthColumn, labelColumn, facetColumn, beeswarmAnchor, settingsKey, columns, preparedRows, lenientRows]
  );
  const codeMode = customEnabled ? "code" : "catalog";
  const generatedCode = codeResult.kind === "code" ? codeResult.code : "";
  const baseCode = codeMode === "code" ? (savedCode ?? generatedCode) : generatedCode;
  const [customDraft, setCustomDraft] = useState(baseCode);
  // While the tab is closed an untouched draft is blank (its base is ""). Opening the tab fills it in this same render,
  // so the editor never paints empty first; an edited draft is kept, as the effect below would do one commit later.
  const [draftShown, setDraftShown] = useState(codeWanted);
  if (draftShown !== codeWanted) {
    setDraftShown(codeWanted);
    if (codeWanted && !customDraft.trim()) setCustomDraft(baseCode);
  }
  const [runToken, setRunToken] = useState(0);
  const [codeState, setCodeState] = useState<CodeChartState>({ phase: "loading", hasDrawing: false });
  const [copyFeedback, setCopyFeedback] = useState<"idle" | "copied">("idle");
  const [plotSize, setPlotSize] = useState({ width: 400, height: 220 });
  const [chartMarkup, setChartMarkup] = useState<string>("");
  const [chartFailure, setChartFailure] = useState<ChartFailure | null>(null);
  const [chartEmpty, setChartEmpty] = useState(false);
  const [chartWarnings, setChartWarnings] = useState<ChartWarning[]>([]);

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

  // The draft follows the base text: the saved code in code mode, the generated code otherwise. An edited draft is kept.
  const lastBaseRef = useRef(baseCode);
  const lastModeRef = useRef(codeMode);
  const lastSavedRef = useRef(savedCode);
  useEffect(() => {
    const previousBase = lastBaseRef.current;
    const modeChanged = lastModeRef.current !== codeMode;
    const savedChanged = lastSavedRef.current !== savedCode;
    lastBaseRef.current = baseCode;
    lastModeRef.current = codeMode;
    lastSavedRef.current = savedCode;
    if (modeChanged || (codeMode === "code" && savedChanged)) {
      setCustomDraft(baseCode);
      return;
    }
    setCustomDraft((draft) => (draft === previousBase || !draft.trim() ? baseCode : draft));
  }, [baseCode, codeMode, savedCode]);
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
    // Only a field the person left empty is held to the selector's list; a column set before (by the assistant, say) stays as it was.
    const emptyDefaults = Object.fromEntries(Object.entries(defaultsPatch).filter(([key]) => !(config as Record<string, unknown>)[key])) as Partial<ChartConfig>;
    const selectableDefaults = { ...defaultsPatch, ...keepSelectableDefaults(sanitizedConfig, emptyDefaults, getChartCatalogEntry(sanitizedConfig.chartCatalogId, sanitizedConfig.chartType), columns) };
    const merged = { ...incompatiblePatch, ...selectableDefaults };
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
    // A code chart is drawn by CodeChartView inside the sandbox: this effect only draws catalog charts.
    if (customEnabled || data.length === 0 || !isChartReady({ chartType, xColumn, yColumn, x2Column, y2Column, colorColumn, sizeColumn, lengthColumn, labelColumn, facetColumn }, selectedCatalogEntry)) {
      setChartMarkup("");
      setChartFailure(null);
      setChartEmpty(false);
      setChartWarnings([]);
      return;
    }

    if (programResult.kind === "empty") {
      setChartMarkup("");
      setChartFailure(null);
      setChartEmpty(true);
      setChartWarnings([]);
      return;
    }

    let cancelled = false;

    async function renderChart() {
      try {
        const Plot = await import("@observablehq/plot");
        if (cancelled) return;

        // ── Direct chart path: the program the «Código» tab prints is the one that is run ──
        if (programResult.kind === "program") {
          // A bar of a column with no values would be a bar of 0 (Plot sums nulls to 0): say there is nothing to draw.
          const valueColumn = programResult.chart === "horizontal-bar" ? xColumn : BAR_VALUE_ON_Y.has(programResult.chart) ? yColumn : undefined;
          if (valueColumn && columnHasNoValues(preparedRows, valueColumn)) {
            setChartMarkup("");
            setChartFailure(null);
            setChartEmpty(true);
            setChartWarnings([]);
            return;
          }
          const drawn = renderDirectChart({ Plot, program: programResult.program, datos: preparedRows, columns, plotSize, scaleColumns: programResult.scaleColumns });
          if (!cancelled) {
            setChartMarkup(drawn.markup);
            setChartFailure(null);
            setChartEmpty(false);
            setChartWarnings(drawn.warnings);
          }
          return;
        }

        // ── Standard chart path ──
        const marks: PlotModule.Markish[] = [];
        const plotOptions: Record<string, unknown> = {};
        const variantId = selectedCatalogEntry?.id ?? chartType ?? "";
        const spikeMapVariant = selectedCatalogEntry?.id === "spike-map";
        const geospatialVariant = ["world-choropleth", "dot-map", "spike-map", "arc-map"].includes(selectedCatalogEntry?.id ?? "");

        const ctx = { Plot, data: plotData, marks, plotOptions, plotSize, xColumn, yColumn, x2Column, y2Column, colorColumn, sizeColumn, lengthColumn, labelColumn, facetColumn, columns, geometryColumn: geometryColumn ?? undefined, normalizedBeeswarmAnchor };

        // ── Dispatch to chart builder ──
        let showColorLegend = false;
        let showGrid = true;
        let legendOptions: Record<string, unknown> | null = null;

        let result: { showColorLegend: boolean; legendOptions: Record<string, unknown> | null; showGrid: boolean };

        switch (variantId) {
          case "waffle-chart":         result = buildWaffleChart(ctx); break;
          case "waterfall-chart":      result = buildWaterfallChart(ctx); break;
          case "world-choropleth":     result = buildChoropleth(ctx); break;
          case "dot-map":              result = buildDotMap(ctx); break;
          case "spike-map":
          case "spike":                result = buildSpikeMap(ctx); break;
          case "arc-map":
          case "arc":                  result = await buildArcMap(ctx); break;
          case "treemap":              result = await buildTreemap(ctx); break;
          case "sankey-diagram":       result = await buildSankeyDiagram(ctx); break;
          case "pie":                  result = buildPieChart(ctx); break;
          default:
            if (xColumn && yColumn) marks.push(Plot.barY(data, { x: xColumn, y: yColumn, fill: BASE_CHART_COLOR }));
            result = { showColorLegend: false, legendOptions: null, showGrid: true };
        }

        showColorLegend = result.showColorLegend;
        legendOptions = result.legendOptions;
        showGrid = result.showGrid;

        if (marks.length === 0) {
          if (!cancelled) { setChartMarkup(""); setChartFailure(null); setChartEmpty(true); setChartWarnings([]); }
          return;
        }

        // ── Post-processing (margin, axis labels, color legend) ──
        const { color: variantColorOptions, ...restPlotOptions } = plotOptions as Record<string, unknown> & { color?: Record<string, unknown> };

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
        const dynamicMarginBottom = variantId === "grid-cartogram" || variantId === "grid" ? 12 : Math.max(getMarginBottomForLabels(xUniqueLabels, xTickRotate, plotSize.height), getMarginBottomForLabels(fxUniqueLabels, fxTickRotate, plotSize.height));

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
  }, [plotData, chartType, colorColumn, customEnabled, facetColumn, labelColumn, lengthColumn, sizeColumn, xColumn, x2Column, yColumn, y2Column, data, columns, geometryColumn, normalizedBeeswarmAnchor, plotSize, selectedCatalogEntry, programResult, preparedRows]);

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
  const chartDescription = customEnabled
    ? (config.title ? t("charts.chart.descriptionCustomTitled", { title: config.title }) : t("charts.chart.descriptionCustom"))
    : (config.title
      ? t("charts.chart.descriptionTitled", { title: config.title, type: selectedCatalogEntry?.label ?? t("charts.chart.typeFallback"), columns: plottedColumns.join(", ") })
      : t("charts.chart.description", { type: selectedCatalogEntry?.label ?? t("charts.chart.typeFallback"), columns: plottedColumns.join(", ") }));

  const updateChartConfig = (patch: Partial<ChartConfig>) => {
    const nextConfig = { ...config, ...patch } as ChartConfig;
    const incompatiblePatch = getCompatibleConfigPatch(nextConfig);
    updateNodeConfig(node.id, { ...patch, ...incompatiblePatch } as Partial<ChartConfig>);
  };

  const rerunCodeChart = () => setRunToken((token) => token + 1);

  // «Ejecutar» saves the code, turns code mode on and draws in a clean sandbox; it never goes back to the catalog.
  // Outside code mode, the untouched generated text is what the catalog already draws: «Ejecutar» does nothing, so
  // the chart keeps following the data, the size and the settings.
  const applyCustomDraft = () => {
    if (!customDraft.trim()) return;
    if (codeMode === "catalog" && customDraft === generatedCode) return;
    clearChartRunMarker(node.id);
    updateNodeConfig(node.id, { customCode: customDraft, customEnabled: true, customBaseChartId: selectedCatalogEntry?.id ?? customBaseChartId ?? chartCatalogId } as Partial<ChartConfig>);
    rerunCodeChart();
  };

  // What the «Código» tab shows: the editor (saved code in code mode, generated code otherwise) or the reason there is none.
  const codePanelView: ChartCodePanelView = codeMode === "code" || codeResult.kind === "code"
    ? {
        kind: "editor",
        value: customDraft,
        onChange: setCustomDraft,
        onRun: applyCustomDraft,
        ...(codeMode === "catalog" && savedCode !== undefined && customDraft !== savedCode ? { onRestore: () => {
          setCustomDraft(savedCode);
          // The button disappears with this render: keep focus in the editor that was just filled.
          document.getElementById(`vt-chart-panel-${node.id}-customs`)?.querySelector("textarea")?.focus();
        } } : {}),
      }
    : codeResult.kind === "not-ready" ? { kind: "message", text: getChartSetupMessage(config, selectedCatalogEntry) }
    : codeResult.kind === "empty" ? { kind: "message", text: t("charts.states.noMarks") }
    : codeResult.kind === "setup" ? { kind: "message", text: codeResult.message }
    : codeResult.kind === "failed" ? { kind: "message", text: t("charts.code.generationFailed") }
    : { kind: "not-convertible" };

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

  const presentationEmptyState = (title: string, description: string, tone: "neutral" | "error" = "neutral") => (
    <div className={`flex h-full min-h-[220px] items-center justify-center rounded-2xl px-6 text-center ${tone === "error" ? "border border-red-100 bg-red-50/80" : "border border-slate-100 bg-slate-50/70"}`}>
      <div className="max-w-xs space-y-2">
        <div className={`text-sm font-semibold ${tone === "error" ? "text-danger-ink" : "text-ink-secondary"}`}>{title}</div>
        <div className={`text-xs leading-relaxed ${tone === "error" ? "text-danger-ink" : "text-ink-muted"}`}>{description}</div>
      </div>
    </div>
  );

  const failureMessage = chartFailure ? (chartFailure.type === "setup" ? chartFailure.message : chartFailure.human.title) : "";

  const chartSurface = (className: string) => (
    <div role="img" aria-label={chartDescription} className={className} dangerouslySetInnerHTML={{ __html: chartMarkup }} />
  );

  // ── Code chart (drawn in the sandbox) ──
  const isCodeChart = Boolean(customEnabled && savedCode !== undefined && data.length > 0);
  const displayedWarnings = isCodeChart ? (codeState.phase === "drawn" ? describePlotWarnings(codeState.warnings, {}, {}, true) : []) : chartWarnings;
  const codeChartView = (surfaceClassName: string, variant: "editor" | "presentation") => (
    <CodeChartView
      nodeId={node.id}
      code={savedCode ?? ""}
      rows={data}
      columns={columns}
      temporalText={temporalTextForSavedCode(savedCode ?? "")}
      totalRows={upstreamNode?.result?.totalRows ?? data.length}
      title={chartDescription}
      surfaceClassName={surfaceClassName}
      variant={variant}
      runToken={runToken}
      onRerun={rerunCodeChart}
      onState={setCodeState}
    />
  );

  if (presentationMode) {
    return (
      <div className="flex h-full min-h-0 flex-col gap-3">
        <div ref={previewRef} className="flex-1 min-h-[220px] min-w-0">
          {data.length === 0 ? presentationEmptyState(t("charts.states.presentationNoSource"), t("charts.states.presentationNoSourceDescription"))
            : !isCodeChart && geoGuidance ? presentationEmptyState(t("charts.states.presentationGeo"), t("charts.states.presentationGeoDescription"))
            : !previewReady ? presentationEmptyState(t("charts.states.presentationNotConfigured"), t("charts.states.presentationNotConfiguredDescription"))
            : isCodeChart ? codeChartView("block h-full min-h-[220px] w-full rounded-xl border border-slate-100 bg-white shadow-sm", "presentation")
            : chartFailure ? presentationEmptyState(t("charts.states.presentationUnavailable"), failureMessage, "error")
            : chartEmpty ? presentationEmptyState(t("charts.states.presentationUnavailable"), t("charts.states.presentationNoMarksDescription"))
            : chartSurface("chart-container h-full min-h-[220px] rounded-xl border border-slate-100 bg-white p-4 shadow-sm")}
        </div>
        {config.caption && <div className="px-1 text-xs leading-relaxed text-ink-muted">{config.caption}</div>}
      </div>
    );
  }

  // `alert`: the pill says why nothing is drawn (no geometries, no marks), so a screen reader announces it.
  const statePill = (message: string, alert = false) => (
    <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-border-strong bg-gray-50/60 px-4">
      <div role={alert ? "alert" : undefined} className="inline-flex items-center gap-2 rounded-full border border-gray-200 bg-white/90 px-3 py-1.5 text-[11px] font-medium text-ink-muted shadow-sm">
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
                    <button key={tab} id={tabId(tab)} type="button" role="tab" aria-selected={activeTab === tab} aria-controls={activeTab === tab ? panelId(tab) : undefined} tabIndex={activeTab === tab ? 0 : -1} onKeyDown={(event) => onTabKeyDown(event, tab)} onClick={() => { setActiveTab(tab); setIsSidebarCollapsed(false); }} className={`shrink-0 rounded-md px-1.5 py-1 text-[11px] font-medium transition-colors ${activeTab === tab ? "bg-chosen-soft text-chosen-strong-hover" : "text-ink-muted hover:bg-gray-50 hover:text-ink"}`}>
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
                    <div>
                      <label htmlFor={`vt-chart-title-${node.id}`} className={labelClass}>{t("charts.options.title")}</label>
                      <input id={`vt-chart-title-${node.id}`} type="text" placeholder={t("charts.options.titlePlaceholder")} value={config.title || ""} onChange={(e) => updateChartConfig({ title: e.target.value.trim() ? e.target.value : undefined } as Partial<ChartConfig>)} className={`${fieldClass} placeholder:text-ink-subtle`} />
                    </div>
                    <div>
                      <label htmlFor={`vt-chart-caption-${node.id}`} className={labelClass}>{t("charts.options.caption")}</label>
                      <input id={`vt-chart-caption-${node.id}`} type="text" placeholder={t("charts.options.captionPlaceholder")} value={config.caption || ""} onChange={(e) => updateChartConfig({ caption: e.target.value.trim() ? e.target.value : undefined } as Partial<ChartConfig>)} className={`${fieldClass} placeholder:text-ink-subtle`} />
                    </div>
                    {!customEnabled && programResult.kind === "program" && (
                      <ChartSettingsFields
                        nodeId={node.id}
                        chart={programResult.chart}
                        config={config}
                        settings={settings}
                        onChange={(next) => updateChartConfig({ chartSettings: next } as Partial<ChartConfig>)}
                        fieldClass={fieldClass}
                        labelClass={labelClass}
                        sectionHeadingClass={sectionHeadingClass}
                      />
                    )}
                    <button type="button" onClick={() => setActiveTab("data")} className={`mt-1 w-full ${navButtonClass}`}>{t("charts.options.backData")}</button>
                  </div>
                )}

                {activeTab === "customs" && (
                  <div role="tabpanel" id={panelId("customs")} aria-labelledby={tabId("customs")} className="space-y-2 px-1">
                    <ChartCodePanel view={codePanelView} />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Chart preview */}
        <div className="flex-1 min-w-0 min-h-0">
          <div className="flex h-full min-h-0 flex-col gap-2">
            {config.title && <div className="px-1 text-[11px] font-semibold text-ink-secondary">{config.title}</div>}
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
                statePill(geoGuidance, true)
              ) : !previewReady ? (
                statePill(setupMessage)
              ) : isCodeChart ? (
                codeChartView("block h-full min-h-40 w-full rounded-lg border-0 bg-white", "editor")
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
                statePill(t("charts.states.noMarks"), true)
              ) : !chartMarkup ? (
                <div aria-busy="true" className="flex h-40 items-center justify-center text-[11px] text-ink-muted">{t("charts.chart.drawing")}</div>
              ) : (
                chartSurface(`chart-container h-full overflow-hidden rounded-lg bg-white ${isGeospatialChart ? "p-0" : "p-2"}`)
              )}
            </div>
            {config.caption && <div className="px-1 text-[11px] leading-relaxed text-ink-muted">{config.caption}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
