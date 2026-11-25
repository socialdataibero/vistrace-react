import { CHART_CATALOG } from "@/lib/chartCatalog";
import type { ChartConfig, ChartType } from "@/types/nodes";

/**
 * The golden matrix: every direct chart type of the catalog, over datasets chosen to exercise
 * ticks, legends, margins, temporal axes and the setup error. One case = one `ChartNode` render at one size.
 */
export interface GoldenSize {
  width: number;
  height: number;
}

export interface GoldenCase {
  id: string;
  chartCatalogId?: string;
  chartType: ChartType;
  fields: Partial<Pick<ChartConfig, "xColumn" | "yColumn" | "x2Column" | "y2Column" | "colorColumn" | "sizeColumn" | "lengthColumn" | "labelColumn" | "facetColumn">>;
  beeswarmAnchor?: "top" | "middle" | "bottom";
  datasetId: string;
  size: GoldenSize;
}

export const SIZE_NORMAL: GoldenSize = { width: 400, height: 220 };
export const SIZE_NARROW: GoldenSize = { width: 340, height: 220 };
export const SIZE_LARGE: GoldenSize = { width: 900, height: 420 };

/** The 19 direct types, in catalog id form. */
export const GOLDEN_TYPE_IDS = [
  "vertical-bar", "horizontal-bar", "grouped-bar", "stacked-bar", "histogram", "temporal-histogram", "line-chart",
  "multi-series-line", "area-chart", "scatterplot", "bubble-chart", "dot-comparison", "beeswarm", "box-plot",
  "faceted-dodge", "barcode-strip-plot", "heatmap", "grid-cartogram", "link-chart",
] as const;
export type GoldenTypeId = (typeof GOLDEN_TYPE_IDS)[number];

type Short = { x?: string; y?: string; x2?: string; y2?: string; color?: string; size?: string; len?: string; label?: string; facet?: string };
type Sizes = "N" | "S" | "L" | "NS" | "SL" | "NL" | "NSL"; // N = 400x220, S = 340x220, L = 900x420
const SIZE_BY_LETTER: Record<string, { tag: string; size: GoldenSize }> = {
  N: { tag: "400x220", size: SIZE_NORMAL },
  S: { tag: "340x220", size: SIZE_NARROW },
  L: { tag: "900x420", size: SIZE_LARGE },
};

const cases: GoldenCase[] = [];

function expand(short: Short): GoldenCase["fields"] {
  const fields: GoldenCase["fields"] = {};
  if (short.x) fields.xColumn = short.x;
  if (short.y) fields.yColumn = short.y;
  if (short.x2) fields.x2Column = short.x2;
  if (short.y2) fields.y2Column = short.y2;
  if (short.color) fields.colorColumn = short.color;
  if (short.size) fields.sizeColumn = short.size;
  if (short.len) fields.lengthColumn = short.len;
  if (short.label) fields.labelColumn = short.label;
  if (short.facet) fields.facetColumn = short.facet;
  return fields;
}

function add(type: GoldenTypeId, datasetId: string, short: Short, sizes: Sizes = "N", extra: { anchor?: GoldenCase["beeswarmAnchor"]; tag?: string } = {}) {
  const entry = CHART_CATALOG.find((candidate) => candidate.id === type);
  if (!entry?.chartType) throw new Error(`Catalog entry without chartType: ${type}`);
  const label = extra.tag ?? Object.entries(short).map(([key, value]) => `${key}-${value}`).join(".");
  for (const letter of sizes) {
    const { tag, size } = SIZE_BY_LETTER[letter];
    cases.push({
      id: `${type}.${datasetId}.${label}${extra.anchor ? `.${extra.anchor}` : ""}.${tag}`,
      chartCatalogId: type,
      chartType: entry.chartType,
      fields: expand(short),
      beeswarmAnchor: extra.anchor,
      datasetId,
      size,
    });
  }
}

/** A legacy alias: no catalog id, only the chart type. */
function alias(chartType: ChartType, datasetId: string, short: Short) {
  cases.push({ id: `alias-${chartType}.${datasetId}.${Object.entries(short).map(([key, value]) => `${key}-${value}`).join(".")}.400x220`, chartType, fields: expand(short), datasetId, size: SIZE_NORMAL });
}

// ── vertical-bar ──
add("vertical-bar", "ventas5", { x: "producto", y: "ventas" }, "NSL");
add("vertical-bar", "ventas5", { x: "producto", y: "precio_medio", color: "region" });
add("vertical-bar", "ventas5", { x: "producto", y: "tasa_conversion" });
add("vertical-bar", "ventas5", { x: "producto", y: "margen" });
add("vertical-bar", "ventas5", { x: "producto", y: "balance" });
add("vertical-bar", "ventas5", { x: "producto", y: "pequeno" });
add("vertical-bar", "cats16", { x: "categoria", y: "valor" }, "NS");
add("vertical-bar", "cats16", { x: "categoria", y: "valor", color: "grupo" });
add("vertical-bar", "cats60", { x: "departamento", y: "presupuesto" }, "NSL");
add("vertical-bar", "cats60", { x: "departamento", y: "presupuesto", color: "grupo12" });
add("vertical-bar", "aniosTxt", { x: "anio", y: "valor" });
add("vertical-bar", "fechaCat", { x: "fecha", y: "ingresos" });
alias("bar", "ventas5", { x: "producto", y: "ventas" });

// ── horizontal-bar (x is the value, y the category) ──
add("horizontal-bar", "ventas5", { x: "ventas", y: "producto" }, "NS");
add("horizontal-bar", "ventas5", { x: "precio_medio", y: "producto", color: "region" });
add("horizontal-bar", "ventas5", { x: "balance", y: "producto" });
add("horizontal-bar", "cats16", { x: "valor", y: "categoria" }, "NS");
add("horizontal-bar", "cats60", { x: "presupuesto", y: "departamento" }, "NS");
add("horizontal-bar", "cats60", { x: "presupuesto", y: "departamento", color: "grupo12" });
alias("barX", "ventas5", { x: "ventas", y: "producto" });

// ── grouped-bar (y value, colour = bar in the group, facet = group) ──
add("grouped-bar", "ventas5", { y: "ventas", color: "producto", facet: "region" }, "NS");
add("grouped-bar", "ventas5", { y: "precio_medio", color: "producto", facet: "region" });
add("grouped-bar", "cats16", { y: "valor", color: "grupo", facet: "categoria" }, "NS");
add("grouped-bar", "cats60", { y: "presupuesto", color: "grupo12", facet: "departamento" });
add("grouped-bar", "ventas5", { y: "balance", color: "region", facet: "producto" });

// ── stacked-bar ──
add("stacked-bar", "stackHi", { x: "periodo", y: "monto", color: "segmento" }, "NS");
add("stacked-bar", "stackLo", { x: "periodo", y: "monto", color: "segmento" }, "NS");
add("stacked-bar", "ventas5", { x: "producto", y: "ventas", color: "region" });
add("stacked-bar", "cats16", { x: "categoria", y: "valor", color: "grupo" });
add("stacked-bar", "cats60", { x: "departamento", y: "presupuesto", color: "grupo12" });

// ── histogram and temporal-histogram ──
add("histogram", "ventas5", { x: "ventas" }, "NS");
add("histogram", "enjambre", { x: "salario" });
add("histogram", "ventas5", { x: "tasa_conversion" });
add("temporal-histogram", "fecha90", { x: "fecha" }, "NSL");
add("temporal-histogram", "fecha10y", { x: "fecha" }, "NSL");
add("temporal-histogram", "ts1d", { x: "momento" });
add("temporal-histogram", "isoTxt", { x: "marca" });
add("temporal-histogram", "aniosInt", { x: "anio" });

// ── line-chart ──
add("line-chart", "fecha90", { x: "fecha", y: "valor" }, "NSL");
add("line-chart", "fecha90", { x: "fecha", y: "valor", color: "serie" });
add("line-chart", "fecha10y", { x: "fecha", y: "valor" }, "NSL");
add("line-chart", "ts1d", { x: "momento", y: "lecturas" }, "NS");
add("line-chart", "isoTxt", { x: "marca", y: "carga" });
add("line-chart", "aniosInt", { x: "anio", y: "valor", color: "serie" });
add("line-chart", "aniosTxt", { x: "anio", y: "valor" });
add("line-chart", "cats16", { x: "categoria", y: "valor" });

// ── multi-series-line ──
add("multi-series-line", "fecha90", { x: "fecha", y: "valor", color: "serie" }, "NS");
add("multi-series-line", "fecha10y", { x: "fecha", y: "valor", color: "serie" });
add("multi-series-line", "ts1d", { x: "momento", y: "lecturas", color: "sensor" });
add("multi-series-line", "aniosInt", { x: "anio", y: "valor", color: "serie" });
add("multi-series-line", "aniosTxt", { x: "anio", y: "valor", color: "serie" });

// ── area-chart ──
add("area-chart", "fecha90", { x: "fecha", y: "valor" }, "NS");
add("area-chart", "fecha90", { x: "fecha", y: "valor", color: "serie" });
add("area-chart", "fecha10y", { x: "fecha", y: "valor" });
add("area-chart", "ts1d", { x: "momento", y: "lecturas" });
add("area-chart", "aniosInt", { x: "anio", y: "valor" });

// ── scatterplot ──
add("scatterplot", "dispersion", { x: "x_valor", y: "y_valor" }, "NSL");
add("scatterplot", "dispersion", { x: "x_valor", y: "y_valor", color: "grupo" });
add("scatterplot", "fecha90", { x: "fecha", y: "valor" });
add("scatterplot", "ventas5", { x: "ventas", y: "balance" });
add("scatterplot", "cats60", { x: "presupuesto", y: "puntaje", color: "grupo12" });
alias("scatter", "dispersion", { x: "x_valor", y: "y_valor" });

// ── bubble-chart ──
add("bubble-chart", "dispersion", { x: "x_valor", y: "y_valor", size: "tam" }, "NS");
add("bubble-chart", "dispersion", { x: "x_valor", y: "y_valor", size: "tam", color: "grupo" });
add("bubble-chart", "cats60", { x: "presupuesto", y: "puntaje", size: "tamano", color: "grupo12" });

// ── dot-comparison (x category, y value) ──
add("dot-comparison", "ventas5", { x: "producto", y: "ventas" }, "NSL");
add("dot-comparison", "ventas5", { x: "producto", y: "precio_medio", color: "region" });
add("dot-comparison", "ventas5", { x: "producto", y: "balance" });
add("dot-comparison", "cats16", { x: "categoria", y: "valor" }, "NS");
add("dot-comparison", "cats16", { x: "categoria", y: "valor", color: "grupo" });
add("dot-comparison", "cats60", { x: "departamento", y: "presupuesto" }, "NSL");
add("dot-comparison", "cats60", { x: "departamento", y: "presupuesto", color: "grupo12" });
alias("dot", "ventas5", { x: "producto", y: "ventas" });

// ── beeswarm ──
add("beeswarm", "enjambre", { x: "salario" }, "NS", { anchor: "middle" });
add("beeswarm", "enjambre", { x: "salario" }, "N", { anchor: "top" });
add("beeswarm", "enjambre", { x: "salario" }, "N", { anchor: "bottom" });
add("beeswarm", "enjambre", { x: "salario", color: "nivel" }, "N", { anchor: "middle" });
add("beeswarm", "enjambre", { x: "salario", color: "antiguedad" }, "N", { anchor: "middle" });

// ── box-plot (x category, y value) ──
add("box-plot", "cajas", { x: "lote", y: "peso" }, "NSL");
add("box-plot", "ventas5", { x: "producto", y: "ventas" }, "NS");
add("box-plot", "cats16", { x: "categoria", y: "valor" });
add("box-plot", "cats60", { x: "departamento", y: "presupuesto" });
add("box-plot", "ventas5", { x: "producto", y: "margen" });

// ── faceted-dodge (x numeric, facet panels) ──
add("faceted-dodge", "facetas", { x: "edad", facet: "ciudad" }, "NS");
add("faceted-dodge", "facetas", { x: "edad", facet: "ciudad", color: "nivel" });
add("faceted-dodge", "ventas5", { x: "ventas", facet: "region" });
add("faceted-dodge", "cats60", { x: "presupuesto", facet: "grupo12" });

// ── barcode-strip-plot (x numeric, y category, colour group) ──
add("barcode-strip-plot", "soloValores", { x: "lectura" }, "NS");
add("barcode-strip-plot", "enjambre", { x: "salario", y: "nivel" }, "N");
add("barcode-strip-plot", "enjambre", { x: "salario", y: "nivel", color: "nivel" }, "N");
add("barcode-strip-plot", "cats60", { x: "presupuesto", y: "grupo12", color: "grupo12" });
add("barcode-strip-plot", "cats60", { x: "presupuesto", y: "departamento" });

// ── heatmap ──
add("heatmap", "calor", { x: "dia", y: "franja" }, "NSL");
add("heatmap", "calor", { x: "dia", y: "franja", color: "visitas" }, "NSL");
add("heatmap", "ventas5", { x: "producto", y: "region", color: "ventas" });
add("heatmap", "cats60", { x: "grupo12", y: "departamento" });
add("heatmap", "cats16", { x: "categoria", y: "grupo", color: "valor" });

// ── grid-cartogram ──
add("grid-cartogram", "cartRatioSin", { x: "columna", y: "fila", color: "indice" }, "NS");
add("grid-cartogram", "cartRatio", { x: "columna", y: "fila", color: "indice", label: "nombre" });
add("grid-cartogram", "cartPlainSin", { x: "columna", y: "fila", color: "indice" }, "NS");
add("grid-cartogram", "cartPlain", { x: "columna", y: "fila", color: "indice", label: "nombre" });
add("grid-cartogram", "cartInvalid", { x: "columna", y: "fila", color: "indice", label: "nombre" });

// ── link-chart ──
add("link-chart", "enlaces", { x: "antes_x", y: "antes_y", x2: "despues_x", y2: "despues_y" }, "NS");
add("link-chart", "enlaces", { x: "antes_x", y: "antes_y", x2: "despues_x", y2: "despues_y", label: "pais" }, "N");
add("link-chart", "enlaces", { x: "antes_x", y: "antes_y", x2: "despues_x", y2: "despues_y", color: "bloque" });
add("link-chart", "enlaces", { x: "antes_x", y: "antes_y", x2: "despues_x", y2: "despues_y", color: "bloque", label: "pais" });

add("scatterplot", "dispersion", { x: "x_valor", y: "y_valor", color: "grupo" }, "L");
add("line-chart", "fecha90", { x: "fecha", y: "valor", color: "serie" }, "L");

// Narrow twins: the first three 400x220 cases of each type also get a 340x220 twin (the minimum node width).
for (const type of GOLDEN_TYPE_IDS) {
  const own = cases.filter((c) => c.chartCatalogId === type);
  const narrowIds = new Set(own.filter((c) => c.size.width === 340).map((c) => c.id.replace(".340x220", "")));
  let added = 0;
  for (const c of own.filter((candidate) => candidate.size.width === 400)) {
    const base = c.id.replace(".400x220", "");
    if (added >= 3) break;
    added += 1;
    if (narrowIds.has(base)) continue;
    cases.push({ ...c, id: `${base}.340x220`, size: SIZE_NARROW });
  }
}

export const GOLDEN_CASES: readonly GoldenCase[] = cases;

/** The golden file a case belongs to: aliases live with the type their chart type falls back to. */
export function goldenFileOf(goldenCase: GoldenCase): string {
  if (goldenCase.chartCatalogId) return goldenCase.chartCatalogId;
  const fallback = { bar: "vertical-bar", barX: "horizontal-bar", dot: "dot-comparison", scatter: "scatterplot" } as Record<string, string>;
  const file = fallback[goldenCase.chartType];
  if (!file) throw new Error(`Alias without a golden file: ${goldenCase.chartType}`);
  return file;
}

if (new Set(cases.map((c) => c.id)).size !== cases.length) throw new Error("Duplicate golden case ids");
