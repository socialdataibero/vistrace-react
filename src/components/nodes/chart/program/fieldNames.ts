import type { ChartConfig } from "@/types/nodes";
import type { DirectChartId } from "../chartSettings";

/** The roles a column can play in a chart, in the order the constants are printed (contract 2.3). */
export type FieldRole = "x" | "y" | "x2" | "y2" | "color" | "size" | "label" | "facet";

export const ROLE_ORDER: readonly FieldRole[] = ["x", "y", "x2", "y2", "color", "size", "label", "facet"];

export const ROLE_CONFIG_KEY: Record<FieldRole, keyof ChartConfig> = {
  x: "xColumn",
  y: "yColumn",
  x2: "x2Column",
  y2: "y2Column",
  color: "colorColumn",
  size: "sizeColumn",
  label: "labelColumn",
  facet: "facetColumn",
};

type RoleNames = Partial<Record<FieldRole, string>>;

/** The name of the constant that holds the column of each role, per type. */
export const FIELD_NAMES: Record<DirectChartId, RoleNames> = {
  "vertical-bar": { x: "categoria", y: "valor", color: "color" },
  "horizontal-bar": { x: "valor", y: "categoria", color: "color" },
  "grouped-bar": { y: "valor", color: "serie", facet: "grupo" },
  "stacked-bar": { x: "categoria", y: "valor", color: "segmento" },
  histogram: { x: "valor" },
  "temporal-histogram": { x: "tiempo" },
  "line-chart": { x: "tiempo", y: "valor", color: "color" },
  "area-chart": { x: "tiempo", y: "valor", color: "color" },
  "multi-series-line": { x: "tiempo", y: "valor", color: "serie" },
  scatterplot: { x: "ejeX", y: "ejeY", color: "color" },
  "bubble-chart": { x: "ejeX", y: "ejeY", color: "color", size: "tamano" },
  "dot-comparison": { x: "categoria", y: "valor", color: "color" },
  beeswarm: { x: "valor", color: "color" },
  "box-plot": { x: "categoria", y: "valor" },
  "faceted-dodge": { x: "valor", color: "color", facet: "grupo" },
  "barcode-strip-plot": { x: "valor", y: "categoria", color: "grupo" },
  heatmap: { x: "ejeX", y: "ejeY", color: "valor" },
  "grid-cartogram": { x: "cuadriculaX", y: "cuadriculaY", color: "valor", label: "etiqueta" },
  "link-chart": { x: "inicioX", y: "inicioY", x2: "finX", y2: "finY", color: "color", label: "etiqueta" },
};

/** The roles a type cannot draw without (the precondition of contract 2.5). */
export const REQUIRED_ROLES: Record<DirectChartId, readonly FieldRole[]> = {
  "vertical-bar": ["x", "y"],
  "horizontal-bar": ["x", "y"],
  "grouped-bar": ["y", "color", "facet"],
  "stacked-bar": ["x", "y", "color"],
  histogram: ["x"],
  "temporal-histogram": ["x"],
  "line-chart": ["x", "y"],
  "area-chart": ["x", "y"],
  "multi-series-line": ["x", "y", "color"],
  scatterplot: ["x", "y"],
  "bubble-chart": ["x", "y", "size"],
  "dot-comparison": ["x", "y"],
  beeswarm: ["x"],
  "box-plot": ["x", "y"],
  "faceted-dodge": ["x", "facet"],
  "barcode-strip-plot": ["x"],
  heatmap: ["x", "y"],
  "grid-cartogram": ["x", "y", "color"],
  "link-chart": ["x", "y", "x2", "y2"],
};

/** The array of values that goes with a column constant (`columna(F, <const>)`). */
export const VALUE_ARRAY_NAMES: Record<string, string> = {
  categoria: "categorias",
  valor: "valores",
  tiempo: "tiempos",
  serie: "series",
  grupo: "grupos",
  segmento: "segmentos",
  color: "colores",
  ejeX: "valoresX",
  ejeY: "valoresY",
  inicioX: "valoresX",
  inicioY: "valoresY",
};

/** The six types whose X can be a date (`TEMPORAL_X_VARIANTS` without the aliases). */
export const TEMPORAL_X_CHARTS: readonly DirectChartId[] = [
  "line-chart",
  "multi-series-line",
  "area-chart",
  "temporal-histogram",
  "scatterplot",
  "bubble-chart",
];

export function valueArrayName(constName: string): string {
  const name = VALUE_ARRAY_NAMES[constName];
  if (!name) throw new Error(`No value array for ${constName}`);
  return name;
}
