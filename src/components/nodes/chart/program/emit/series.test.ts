import { charts } from "@/i18n/es/charts";
import { describe, expect, it } from "vitest";
import { CHART_CATALOG } from "@/lib/chartCatalog";
import type { ChartConfig, ColumnInfo } from "@/types/nodes";
import type { ChartSettings } from "../../chartSettings";
import { prepareRows } from "../../sandbox/sandboxProtocol";
import { HELPER_NAMES } from "../helpers/catalog";
import { generateChartCode } from "../generate";

const col = (name: string, type: string): ColumnInfo => ({ name, type, nullable: true });
const COLUMNS = [
  col("estado", "VARCHAR"), col("ventas", "DOUBLE"), col("region", "VARCHAR"), col("anio", "INTEGER"), col("fecha", "DATE"),
  col("texto", "VARCHAR"), col("lat", "DOUBLE"), col("lon", "DOUBLE"), col("tam", "INTEGER"),
];

const ESTADOS = [
  "Aguascalientes", "Baja California", "Campeche", "Chiapas", "Chihuahua", "Coahuila", "Colima", "Durango", "Guanajuato",
  "Guerrero", "Hidalgo", "Jalisco", "Michoacán", "Morelos", "Nayarit", "Nuevo León", "Oaxaca", "Puebla", "Querétaro",
  "Quintana Roo", "San Luis Potosí", "Sinaloa", "Sonora", "Tabasco", "Tamaulipas", "Tlaxcala", "Veracruz", "Yucatán",
  "Zacatecas", "Ciudad de México",
];

/** Two rows per state, as the server sends them. */
function rowsOf(count: number): Record<string, unknown>[] {
  return ESTADOS.slice(0, count).flatMap((estado, i) => [0, 1].map((k) => ({
    estado,
    ventas: 1000 + ((i * 7919 + k * 3571) % 50000),
    region: ["Norte", "Centro", "Sur"][(i + k) % 3],
    anio: 2015 + ((i + k) % 8),
    // DATE text as the server sends it (Date.toJSON()), and ISO text with a space in a VARCHAR column.
    fecha: new Date(Date.UTC(2024, (i * 2 + k) % 12, 1 + ((i * 2 + k) % 27))).toJSON(),
    texto: `2024-${String(1 + ((i * 2 + k) % 12)).padStart(2, "0")}-0${1 + ((i * 2 + k) % 9)} 10:30`,
    lat: (i * 2 + k) % 6,
    lon: Math.floor((i * 2 + k) / 6),
    tam: 1 + ((i * 2 + k) % 5),
  })));
}

/** 12 categories: rotated labels that fit at every width. */
const ROWS = rowsOf(12);
/** 30 categories: the labels are thinned by the width. */
const MANY = rowsOf(30);

const COMPACT = 'new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format';
const WHOLE = 'new Intl.NumberFormat("en-US", { useGrouping: false }).format';

/** The clean code on one line, so layout never matters. */
function flat(
  chart: string,
  fields: Partial<ChartConfig>,
  settings: ChartSettings = {},
  raw: Record<string, unknown>[] = ROWS,
  columns: ColumnInfo[] = COLUMNS,
): string {
  const entry = CHART_CATALOG.find((candidate) => candidate.id === chart);
  const result = generateChartCode({
    config: { chartType: entry?.chartType ?? "bar", chartCatalogId: chart, ...fields },
    columns,
    settings,
    rows: { canonical: prepareRows(raw, columns, { temporalText: "canonical" }), lenient: prepareRows(raw, columns) },
  });
  if (result.kind !== "code") throw new Error(`No code: ${result.kind}`);
  for (const name of HELPER_NAMES) expect(result.code).not.toContain(`${name}(`);
  return result.code
    .replace(/\n\s*\./g, ".")
    .replace(/\s+/g, " ")
    .replace(/([(\[]) /g, "$1")
    .replace(/ ([)\]])/g, "$1");
}

const DATE_FORMAT = 'new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", month: "short", year: "numeric" }).format';
const TEXT_DATES = 'const filas = datos.map((d) => ({ ...d, texto: d.texto == null ? d.texto : new Date(d.texto.replace(" ", "T") + "Z") }));';

describe("histogram and temporal-histogram", () => {
  it("histogram: literal margins, the folded bin and the rule", () => {
    const code = flat("histogram", { xColumn: "ventas" });
    expect(code).toContain("marginBottom: 36, marginLeft: 36,");
    expect(code).toContain('Plot.rectY(datos, Plot.binX({ y: "count" }, { x: "ventas", fill: "#14b8a6" }))');
    expect(code).toContain(`x: { label: "ventas", tickFormat: ${COMPACT} }`);
    expect(code).toContain("Plot.ruleY([0])]");
    expect(code).toContain('y: { label: "Frecuencia" }');
  });

  it("the histogram count label comes from the catalog", () => {
    const original = charts.axisLabels.frequency;
    try {
      (charts.axisLabels as { frequency: string }).frequency = "Veces";
      expect(flat("histogram", { xColumn: "ventas" })).toContain('y: { label: "Veces" }');
    } finally {
      (charts.axisLabels as { frequency: string }).frequency = original;
    }
  });

  it("temporal-histogram: the date format; text dates add the filas line", () => {
    const dated = flat("temporal-histogram", { xColumn: "fecha" });
    expect(dated).toContain(`x: { label: "fecha", tickFormat: ${DATE_FORMAT} }`);
    expect(dated).not.toContain("filas");
    expect(dated).not.toContain("ticks:");
    const text = flat("temporal-histogram", { xColumn: "texto" });
    expect(text.startsWith(`${TEXT_DATES} Plot.plot({`)).toBe(true);
    expect(text).toContain('Plot.rectY(filas, Plot.binX({ y: "count" }, { x: "texto", fill: "#14b8a6" }))');
    expect(text).toContain(`tickFormat: ${DATE_FORMAT}`);
  });

  it("temporal-histogram: text that is not dates is thinned from the width minus 36", () => {
    const rows = MANY.map((row) => ({ ...row, texto: row.estado }));
    const code = flat("temporal-histogram", { xColumn: "texto" }, {}, rows);
    expect(code).not.toContain("filas");
    expect(code).toMatch(/ticks: d3\.sort\(new Set\(datos\.map\(\(d\) => d\.texto\)\)\)\.filter\(.*Math\.floor\(\(width - 36\) \/ \d+\)\)/);
  });

  it("temporal-histogram with a numeric X uses the number format", () => {
    const code = flat("temporal-histogram", { xColumn: "anio" });
    expect(code).toContain(`x: { label: "anio", tickFormat: ${WHOLE} }`);
    expect(code).not.toContain("ticks:");
  });

  it("histogram without a catalog id keeps the stray Y: label and format", () => {
    const entry = CHART_CATALOG.find((candidate) => candidate.id === "histogram");
    const columns = COLUMNS;
    const result = generateChartCode({
      config: { chartType: entry?.chartType ?? "histogram", xColumn: "ventas", yColumn: "anio" },
      columns,
      settings: {},
      rows: { canonical: prepareRows(ROWS, columns, { temporalText: "canonical" }), lenient: prepareRows(ROWS, columns) },
    });
    if (result.kind !== "code") throw new Error(result.kind);
    expect(result.code.replace(/\s+/g, " ")).toContain(`y: { label: "anio", tickFormat: ${WHOLE} }`);
    // With the catalog id the picker sets, the Y is cleared and none of this exists.
    expect(flat("histogram", { xColumn: "ventas", yColumn: "anio" })).not.toContain('"anio"');
  });

  it("only the grid setting applies", () => {
    expect(flat("histogram", { xColumn: "ventas" }, { grid: "off", order: "desc", showValues: true })).toBe(
      flat("histogram", { xColumn: "ventas" }).replace("grid: true, ", ""),
    );
  });
});

describe("line-chart, multi-series-line and area-chart", () => {
  const line = { xColumn: "fecha", yColumn: "ventas" };

  it("line: one mark with the base colour or the colour column", () => {
    const code = flat("line-chart", line);
    expect(code).toContain('Plot.line(datos, { x: "fecha", y: "ventas", stroke: "#14b8a6" })');
    expect(code).toContain(`x: { label: "fecha", tickFormat: ${DATE_FORMAT} }`);
    expect(flat("line-chart", { ...line, colorColumn: "region" })).toContain('Plot.line(datos, { x: "fecha", y: "ventas", stroke: "region" })');
  });

  it("line: text dates in a text column add the filas line and the marks read it", () => {
    const code = flat("line-chart", { xColumn: "texto", yColumn: "ventas" });
    expect(code.startsWith(`${TEXT_DATES} Plot.plot({`)).toBe(true);
    expect(code).toContain('Plot.line(filas, { x: "texto", y: "ventas", stroke: "#14b8a6" })');
  });

  it("multi-series-line strokes by the series and resolves the legend", () => {
    const code = flat("multi-series-line", { ...line, colorColumn: "region" });
    expect(code).toContain('stroke: "region"');
    expect(code).toContain("color: { legend: true, marginLeft: 56 }");
    expect(flat("multi-series-line", { ...line, colorColumn: "estado" })).not.toContain("color: {");
  });

  it("area: the area, then the line in the strong base colour", () => {
    const code = flat("area-chart", line);
    expect(code).toContain('Plot.areaY(datos, { x: "fecha", y: "ventas", fill: "#14b8a6" }), Plot.line(datos, { x: "fecha", y: "ventas", stroke: "#0d9488" })');
    const coloured = flat("area-chart", { ...line, colorColumn: "region" });
    expect(coloured).toContain('fill: "region" }), Plot.line(datos, { x: "fecha", y: "ventas", stroke: "region" })');
  });

  it("the bottom margin is the literal 36 and the grid is a setting", () => {
    expect(flat("line-chart", line)).toContain('marginBottom: 36, marginLeft: 56, style: { fontSize: "10px" }, grid: true,');
    expect(flat("line-chart", line, { grid: "off" })).toContain('marginBottom: 36, marginLeft: 56, style: { fontSize: "10px" }, x:');
  });
});
