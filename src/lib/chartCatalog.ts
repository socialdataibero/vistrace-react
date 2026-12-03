import type { ChartIconName } from "@/components/charts/picker/chart-icons-lucide-outline";
import type { ChartType } from "@/types/nodes";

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

export const CHART_CATALOG: ChartCatalogEntry[] = [
  {
    id: "vertical-bar",
    label: "Columnas",
    iconName: "ChartColumns",
    section: "COMPARISON",
    description: "Barras verticales para comparar categorías.",
    supported: true,
    chartType: "bar",
    fields: { x: "required", y: "required", color: "optional" },
  },
  {
    id: "horizontal-bar",
    label: "Barras",
    iconName: "ChartBars",
    section: "COMPARISON",
    description: "Barras horizontales para ordenar valores y mostrar etiquetas largas.",
    supported: true,
    chartType: "barX",
    fields: { x: "required", y: "required", color: "optional" },
  },
  {
    id: "grouped-bar",
    label: "Barras agrupadas",
    iconName: "ChartGrouped",
    section: "COMPARISON",
    description: "Barras lado a lado agrupadas por categoría y serie.",
    supported: true,
    chartType: "bar",
    fields: { y: "required", color: "required", facet: "required" },
  },
  {
    id: "histogram",
    label: "Histograma",
    iconName: "ChartHistogram",
    section: "DISTRIBUTION",
    description: "Distribución de una variable continua por intervalos.",
    supported: true,
    chartType: "histogram",
    fields: { x: "required" },
  },
  {
    id: "stacked-bar",
    label: "Barras apiladas",
    iconName: "ChartStacked",
    section: "PART-TO-WHOLE",
    description: "Segmentos apilados que muestran la contribución de cada parte por categoría.",
    supported: true,
    chartType: "stackedBar",
    fields: { x: "required", y: "required", color: "required" },
  },
  {
    id: "temporal-histogram",
    label: "Histograma temporal",
    iconName: "ChartTemporal",
    section: "TIME",
    description: "Conteos por intervalo de tiempo.",
    supported: true,
    chartType: "histogram",
    fields: { x: "required" },
  },
  {
    id: "line-chart",
    label: "Línea",
    iconName: "ChartLine",
    section: "TIME",
    description: "Gráfica de línea de una sola serie.",
    supported: true,
    chartType: "line",
    fields: { x: "required", y: "required", color: "optional" },
  },
  {
    id: "multi-series-line",
    label: "Varias líneas",
    iconName: "ChartMultiLine",
    section: "TIME",
    description: "Varias líneas separadas por serie.",
    supported: true,
    chartType: "line",
    fields: { x: "required", y: "required", color: "required" },
  },
  {
    id: "area-chart",
    label: "Área",
    iconName: "ChartArea",
    section: "TIME",
    description: "Gráfica de área que resalta la magnitud a lo largo del tiempo.",
    supported: true,
    chartType: "area",
    fields: { x: "required", y: "required", color: "optional" },
  },
  {
    id: "scatterplot",
    label: "Dispersión",
    iconName: "ChartScatter",
    section: "RELATIONSHIP",
    description: "Relación entre dos variables cuantitativas.",
    supported: true,
    chartType: "scatter",
    fields: { x: "required", y: "required", color: "optional" },
  },
  {
    id: "bubble-chart",
    label: "Burbujas",
    iconName: "ChartBubble",
    section: "RELATIONSHIP",
    description: "Gráfica de dispersión con el tamaño de la burbuja como tercera medida.",
    supported: true,
    chartType: "scatter",
    fields: { x: "required", y: "required", size: "required", color: "optional" },
  },
  {
    id: "dot-comparison",
    label: "Puntos",
    iconName: "ChartDotPlot",
    section: "COMPARISON",
    description: "Comparación de categorías con puntos.",
    supported: true,
    chartType: "dot",
    fields: { x: "required", y: "required", color: "optional" },
  },
  {
    id: "beeswarm",
    label: "Enjambre",
    iconName: "ChartBeeswarm",
    section: "DISTRIBUTION",
    description: "Puntos desplazados para mostrar observaciones individuales sin superponerlas.",
    supported: true,
    chartType: "dot",
    fields: { x: "required", color: "optional" },
  },
  {
    id: "box-plot",
    label: "Cajas y bigotes",
    iconName: "ChartBoxPlot",
    section: "DISTRIBUTION",
    description: "Cuartiles y dispersión por categoría.",
    supported: true,
    chartType: "box",
    fields: { x: "required", y: "required" },
  },
  {
    id: "faceted-dodge",
    label: "Por paneles",
    iconName: "ChartFaceted",
    section: "DISTRIBUTION",
    description: "Gráfica de marcas separada en paneles por categoría.",
    supported: true,
    chartType: "dot",
    fields: { x: "required", facet: "required", color: "optional" },
  },
  {
    id: "barcode-strip-plot",
    label: "Marcas individuales",
    iconName: "ChartStrip",
    section: "DISTRIBUTION",
    description: "Cada registro se representa con una marca delgada.",
    supported: true,
    chartType: "dot",
    fields: { x: "required", y: "optional", color: "optional" },
  },
  {
    id: "heatmap",
    label: "Mapa de calor",
    iconName: "ChartHeatmap",
    section: "RELATIONSHIP",
    description: "Mapa de intensidad en forma de matriz.",
    supported: true,
    chartType: "heatmap",
    fields: { x: "required", y: "required", color: "optional" },
  },
  {
    id: "treemap",
    label: "Mapa de árbol",
    iconName: "ChartTreemap",
    section: "PART-TO-WHOLE",
    description: "Rectángulos anidados que muestran la relación entre partes y total.",
    supported: true,
    chartType: "treemap",
    fields: { x: "required", y: "required", color: "optional" },
  },
  {
    id: "waffle-chart",
    label: "Cuadrícula de proporciones",
    iconName: "ChartWaffle",
    section: "PART-TO-WHOLE",
    description: "Cuadrícula de unidades iguales que muestra la proporción de cada parte.",
    supported: true,
    chartType: "waffle",
    fields: { x: "required", y: "required", color: "optional" },
  },
  {
    id: "waterfall-chart",
    label: "Cascada",
    iconName: "ChartWaterfall",
    section: "PART-TO-WHOLE",
    description: "Aumentos y disminuciones sucesivos hasta el total final.",
    supported: true,
    chartType: "waterfall",
    fields: { x: "required", y: "required", color: "optional" },
  },
  {
    id: "world-choropleth",
    label: "Mapa coroplético",
    iconName: "ChartChoropleth",
    section: "MAPS",
    description: "Valores representados por región geográfica.",
    supported: true,
    chartType: "choropleth",
    fields: { x: "required", y: "required" },
  },
  {
    id: "dot-map",
    label: "Mapa de burbujas",
    iconName: "ChartBubbleMap",
    section: "MAPS",
    description: "Puntos o burbujas sobre un mapa.",
    supported: true,
    chartType: "geoPoint",
    fields: { x: "required", size: "optional", color: "optional" },
  },
  {
    id: "spike-map",
    label: "Mapa de picos",
    iconName: "ChartTemporal",
    section: "MAPS",
    description: "Picos verticales sobre un mapa cuya altura representa la magnitud.",
    supported: true,
    chartType: "spike",
    fields: { x: "required", length: "required", color: "optional" },
  },
  {
    id: "grid-cartogram",
    label: "Cartograma",
    iconName: "ChartCartogram",
    section: "MAPS",
    description: "Mapa de cuadrícula con coordenadas X e Y para cada celda.",
    supported: true,
    chartType: "grid",
    fields: { x: "required", y: "required", color: "required", label: "optional" },
  },
  {
    id: "link-chart",
    label: "Enlaces",
    iconName: "ChartLink",
    section: "FLOW",
    description: "Visualización de conexiones entre orígenes y destinos.",
    supported: true,
    chartType: "link",
    fields: { x: "required", y: "required", x2: "required", y2: "required", color: "optional", label: "optional" },
  },
  {
    id: "sankey-diagram",
    label: "Diagrama de Sankey",
    iconName: "ChartSankey",
    section: "FLOW",
    description: "El grosor del flujo representa la cantidad entre etapas.",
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
