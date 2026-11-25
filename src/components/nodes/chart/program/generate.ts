import type { ChartConfig, ColumnInfo } from "@/types/nodes";
import { t } from "@/i18n";
import { CHART_CATALOG, getChartCatalogEntry } from "@/lib/chartCatalog";
import type { PlotScaleColumns } from "@/lib/chartWarnings";
import { isChartReady, isNumericType } from "../chartUtils";
import {
  resolveDirectChart,
  resolveSettings,
  type ChartSettings,
  type DirectChartId,
} from "../chartSettings";
import type { ChartProgram, Expr, ObjEntry, Section } from "./ast";
import { arr, call, lit, obj, ref, section, stmt } from "./build";
import { HELPER_NAMES } from "./helpers/catalog";
import { FIELD_NAMES, REQUIRED_ROLES, ROLE_CONFIG_KEY, ROLE_ORDER, type FieldRole } from "./fieldNames";
import { printChartProgram } from "./print";
import {
  anchorOf,
  barcodeMode,
  isDateType,
  isTemporalChart,
  styleExpr,
  type EmitCtx,
  type PlotParts,
} from "./emit/common";
import { emitGroupedBar, emitHorizontalBar, emitStackedBar, emitVerticalBar } from "./emit/bars";
import { emitHistogram, emitLine } from "./emit/series";
import {
  emitBarcode,
  emitBeeswarm,
  emitBoxPlot,
  emitDotComparison,
  emitFacetedDodge,
  emitScatter,
} from "./emit/points";
import { emitGridCartogram, emitHeatmap, emitLinkChart } from "./emit/grids";

export interface ChartCodeInput {
  /** The node's config as ChartNode reads it. */
  config: ChartConfig;
  /** Names and SQL types only, never rows. */
  columns: ColumnInfo[];
  settings: ChartSettings;
  /** Default: the type's header and `charts.codeStep.starterLine2`. */
  header?: [string, string];
}

export type ChartProgramResult =
  | { kind: "program"; chart: DirectChartId; program: ChartProgram; scaleColumns: PlotScaleColumns }
  | { kind: "not-ready" }
  | { kind: "not-convertible" }
  | { kind: "empty" };

export type ChartCodeResult =
  | { kind: "code"; code: string }
  | { kind: "not-ready" }
  | { kind: "not-convertible" }
  | { kind: "empty" };

const EMITTERS: Record<DirectChartId, (ctx: EmitCtx) => PlotParts> = {
  "vertical-bar": emitVerticalBar,
  "horizontal-bar": emitHorizontalBar,
  "grouped-bar": emitGroupedBar,
  "stacked-bar": emitStackedBar,
  histogram: emitHistogram,
  "temporal-histogram": emitHistogram,
  "line-chart": emitLine,
  "multi-series-line": emitLine,
  "area-chart": emitLine,
  scatterplot: emitScatter,
  "bubble-chart": emitScatter,
  "dot-comparison": emitDotComparison,
  beeswarm: emitBeeswarm,
  "box-plot": emitBoxPlot,
  "faceted-dodge": emitFacetedDodge,
  "barcode-strip-plot": emitBarcode,
  heatmap: emitHeatmap,
  "grid-cartogram": emitGridCartogram,
  "link-chart": emitLinkChart,
};

/** Names the runtime injects, which a top-level constant must never take (contract F2). */
const RUNTIME_NAMES = new Set([
  "Plot", "d3", "topojson", "datos", "data", "width", "ancho", "height", "alto", "columnas", "totalFilas",
  "TEMAS", "T", "ESTILO", "TIPO", "HALO", "GLOBO", "FUENTE", "punto", "formatear", "diferencia", "poblacion",
  "bloque", "titulo", "subtitulo", "pie", "colorCambio", "MAX_COLOR", "gruposDeColor", "helpers",
  "geometryFeatures", "waffleY", "sankey", "contenedor", "container",
]);

const RESERVED_WORDS = new Set([
  "break", "case", "catch", "class", "const", "continue", "debugger", "default", "delete", "do", "else", "enum",
  "export", "extends", "false", "finally", "for", "function", "if", "import", "in", "instanceof", "let", "new",
  "null", "return", "super", "switch", "this", "throw", "true", "try", "typeof", "var", "void", "while", "with",
  "yield", "await", "async", "static", "implements", "interface", "package", "private", "protected", "public",
  "undefined", "of", "get", "set",
]);

function assertStatementNames(sections: Section[]): void {
  const seen = new Set<string>();
  const helpers = new Set<string>(HELPER_NAMES);
  for (const sec of sections) {
    for (const { name } of sec.statements) {
      if (!/^[a-z][A-Za-z]*$/.test(name) || RESERVED_WORDS.has(name) || RUNTIME_NAMES.has(name) || helpers.has(name)) {
        throw new Error(`Invalid statement name: ${name}`);
      }
      if (seen.has(name)) throw new Error(`Repeated statement name: ${name}`);
      seen.add(name);
    }
  }
}

function typeOfColumn(columns: ColumnInfo[], name: string | undefined): string | undefined {
  if (name === undefined) return undefined;
  return columns.find((info) => info.name === name)?.type;
}

function entryLabel(chart: DirectChartId, config: ChartConfig): string {
  const entry = getChartCatalogEntry(config.chartCatalogId, config.chartType);
  return entry?.label ?? CHART_CATALOG.find((candidate) => candidate.id === chart)?.label ?? chart;
}

/** The roles the program reads: the ones of the type that have a column (the barcode only reads its colour at run time). */
function rolesInUse(
  chart: DirectChartId,
  config: ChartConfig,
  columns: ColumnInfo[],
  names: Partial<Record<FieldRole, string>>,
): FieldRole[] {
  const barcode = chart === "barcode-strip-plot" ? barcodeMode(config, columns) : undefined;
  return ROLE_ORDER.filter((role) => {
    if (names[role] === undefined || !config[ROLE_CONFIG_KEY[role]]) return false;
    if (barcode !== undefined && role === "color") return barcode === "runtime";
    return true;
  });
}

export function generateChartProgram(input: ChartCodeInput): ChartProgramResult {
  const { config, columns } = input;
  const entry = getChartCatalogEntry(config.chartCatalogId, config.chartType);
  if (!isChartReady(config, entry)) return { kind: "not-ready" };
  const chart = resolveDirectChart(entry?.id ?? config.chartType ?? "");
  if (chart === null) return { kind: "not-convertible" };
  if (REQUIRED_ROLES[chart].some((role) => !config[ROLE_CONFIG_KEY[role]])) return { kind: "empty" };

  // A legacy histogram saved without a catalog id may carry a stray Y; today's chart still reads it for its axis.
  const strayY = chart === "histogram" && !config.chartCatalogId && Boolean(config.yColumn);
  const fieldNames: Partial<Record<FieldRole, string>> = strayY ? { ...FIELD_NAMES[chart], y: "ejeY" } : FIELD_NAMES[chart];
  const roles = rolesInUse(chart, config, columns, fieldNames);
  const names: Partial<Record<FieldRole, string>> = {};
  const columnOf: Partial<Record<FieldRole, string>> = {};
  for (const role of roles) {
    names[role] = fieldNames[role];
    columnOf[role] = config[ROLE_CONFIG_KEY[role]] as string;
  }

  // Data preparation (contract 2.4).
  const temporal = isTemporalChart(chart);
  const xType = typeOfColumn(columns, columnOf.x);
  // A DATE/TIMESTAMP-typed X is parsed too: the catalog only turns canonical Date.toJSON() text into Dates, so
  // text of another shape (a JavaScript step) must still reach the axis as the base drew it. It is a no-op on Dates.
  const parseDates = temporal && (xType === undefined || !isNumericType(xType));
  const asText: string[] = [];
  const seenColumns = new Set<string>();
  for (const role of roles) {
    const column = columnOf[role] as string;
    if (temporal && column === columnOf.x) continue;
    if (!isDateType(typeOfColumn(columns, column)) || seenColumns.has(column)) continue;
    seenColumns.add(column);
    asText.push(names[role] as string);
  }
  const prepared = parseDates || asText.length > 0;

  const resolved = resolveSettings(chart, input.settings, config);
  const ctx: EmitCtx = {
    chart,
    config,
    columns,
    resolved,
    rows: prepared ? "filas" : "datos",
    names,
    columnOf,
    anchor: anchorOf(config),
  };
  const parts = EMITTERS[chart](ctx);

  const sections: Section[] = [
    section(
      [t("charts.codegen.columns")],
      roles.map((role) => stmt(names[role] as string, lit(columnOf[role] as string))),
    ),
  ];
  if (prepared) {
    const comments: string[] = [];
    let rows: Expr = ref("datos");
    if (asText.length > 0) {
      comments.push(t("charts.codegen.datesAsText"));
      rows = call.helper("fechasComoTexto", rows, arr(asText.map((name) => ref(name))));
    }
    if (parseDates) {
      comments.push(t("charts.codegen.datesParse"));
      rows = call.helper("conFechas", rows, ref(names.x as string));
    }
    sections.push(section(comments, [stmt("filas", rows)]));
  }
  sections.push(
    section(
      [t("charts.codegen.size")],
      [
        stmt("anchoGrafica", call.math("max", lit(340), ref("width"))),
        stmt("altoGrafica", call.math("max", lit(220), ref("height"))),
      ],
    ),
  );
  if (parts.auto.length > 0) sections.push(section([t("charts.codegen.auto")], parts.auto));
  assertStatementNames(sections);

  const entries: ObjEntry[] = [
    { key: "width", value: ref("anchoGrafica") },
    { key: "height", value: ref("altoGrafica") },
    { key: "marginLeft", value: parts.marginLeft },
    { key: "marginBottom", value: parts.marginBottom },
  ];
  if (parts.marginTop) entries.push({ key: "marginTop", value: parts.marginTop });
  if (parts.marginRight) entries.push({ key: "marginRight", value: parts.marginRight });
  entries.push({ key: "grid", value: lit(parts.grid) }, { key: "style", value: styleExpr() });
  if (parts.fx) entries.push({ key: "fx", value: parts.fx });
  if (parts.x) entries.push({ key: "x", value: parts.x });
  if (parts.y) entries.push({ key: "y", value: parts.y });
  if (parts.color) entries.push({ key: "color", value: parts.color });
  entries.push({ key: "marks", value: arr(parts.marks) });

  const header = input.header ?? [
    t("charts.codegen.header", { type: entryLabel(chart, config) }),
    t("charts.codeStep.starterLine2"),
  ];
  const plot = call.plot("plot", obj(entries));
  const scaleColumns: PlotScaleColumns = {
    x: chart === "grouped-bar" ? config.colorColumn : config.xColumn,
    y: chart === "faceted-dodge" ? config.xColumn : config.yColumn,
    fx: config.facetColumn,
    color: config.colorColumn,
    r: config.sizeColumn,
  };
  return { kind: "program", chart, program: { header: [...header], sections, plot }, scaleColumns };
}

export function generateChartCode(input: ChartCodeInput): ChartCodeResult {
  const result = generateChartProgram(input);
  if (result.kind !== "program") return { kind: result.kind };
  return { kind: "code", code: printChartProgram(result.program) };
}
