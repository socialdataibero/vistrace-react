import { describe, expect, it } from "vitest";
import { charts } from "@/i18n/es/charts";
import { CHART_CATALOG } from "@/lib/chartCatalog";
import type { ChartConfig, ColumnInfo } from "@/types/nodes";
import type { ChartSettings } from "../../chartSettings";
import { prepareRows } from "../../sandbox/sandboxProtocol";
import { HELPER_NAMES } from "../helpers/catalog";
import { ChartSetupError } from "../../chartUtils";
import { generateChartCode } from "../generate";

const col = (name: string, type: string): ColumnInfo => ({ name, type, nullable: true });
const COLUMNS = [
  col("estado", "VARCHAR"), col("ventas", "DOUBLE"), col("region", "VARCHAR"), col("anio", "INTEGER"), col("fecha", "DATE"),
  col("texto", "VARCHAR"), col("lat", "DOUBLE"), col("lon", "DOUBLE"), col("tam", "INTEGER"),
  col("razon", "DOUBLE"),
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
    // Ratios around 1 (0.8 to 1.29).
    razon: 0.8 + (((i * 2 + k) * 37) % 50) / 100,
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

const CELL_VALUE = `${COMPACT}(d.ventas)`;

describe("heatmap", () => {
  const heatmap = { xColumn: "estado", yColumn: "region" };

  it("the legend label of the counts comes from the catalog", () => {
    const original = charts.axisLabels.count;
    try {
      (charts.axisLabels as { count: string }).count = "Cuenta";
      expect(flat("heatmap", heatmap)).toContain('label: "Cuenta"');
    } finally {
      (charts.axisLabels as { count: string }).count = original;
    }
  });

  it("without a colour column counts the rows", () => {
    const code = flat("heatmap", heatmap);
    expect(code).toContain('color: { zero: true, scheme: "blues", legend: true, label: "Conteo" }');
    expect(code).toContain('Plot.cell(datos, Plot.group({ fill: "count" }, { x: "estado", y: "region", inset: 0.5, sort: { y: "fill" } }))');
  });

  it("with a colour column: median by default, and the aggregate setting replaces it", () => {
    const code = flat("heatmap", { ...heatmap, colorColumn: "ventas" });
    expect(code).toContain('Plot.group({ fill: "median" }, { x: "estado", y: "region", fill: "ventas", inset: 0.5, sort: { y: "fill" } })');
    expect(code).toContain(`color: { zero: true, scheme: "blues", legend: true, label: "ventas", tickFormat: ${COMPACT} }`);
    expect(flat("heatmap", { ...heatmap, colorColumn: "ventas" }, { aggregate: "min" })).toContain('Plot.group({ fill: "min" }');
  });

  it("the aggregate setting is ignored without a colour column", () => {
    expect(flat("heatmap", heatmap, { aggregate: "max" })).toBe(flat("heatmap", heatmap));
  });

  it("measures the names of Y, rotates and thins the labels of X", () => {
    const code = flat("heatmap", heatmap);
    expect(code).toContain("marginBottom: 76, marginLeft: 56,");
    expect(code).toContain('x: { tickRotate: -45, label: "estado" }, y: { label: null }');
    expect(flat("heatmap", heatmap, {}, MANY)).toContain(
      'x: { tickRotate: -45, label: "estado", ticks: d3.sort(new Set(datos.map((d) => d.estado))).filter(',
    );
    // A numeric X keeps its number format and is never thinned.
    const numeric = flat("heatmap", { xColumn: "anio", yColumn: "region" }, {}, MANY);
    expect(numeric).toContain(`x: { label: "anio", tickFormat: ${WHOLE} }`);
    expect(numeric).not.toContain("ticks:");
    expect(flat("heatmap", heatmap, { xLabels: "vertical" })).toContain('x: { tickRotate: -90, label: "estado" }');
  });
});

describe("grid-cartogram", () => {
  const cartogram = { xColumn: "lon", yColumn: "lat", colorColumn: "ventas" };

  it("reads datos with the real columns when the cells only rename them, with one margin and hidden axes", () => {
    const code = flat("grid-cartogram", cartogram);
    expect(code.startsWith("Plot.plot({")).toBe(true);
    expect(code).toContain('margin: 12, style: { fontSize: "10px" }, x: { axis: null }, y: { axis: null },');
    expect(code).not.toContain("grid:");
    expect(code).toContain(`color: { scheme: "blues", legend: true, label: "ventas", tickFormat: ${COMPACT} }`);
  });

  it("ratio data takes the diverging scale and the percentage cell text", () => {
    const code = flat("grid-cartogram", { xColumn: "lon", yColumn: "lat", colorColumn: "razon" });
    expect(code).toContain('color: { type: "diverging-log", pivot: 1, scheme: "PiYG", legend: true, label: "razon" }');
    expect(code).toContain(
      'text: (d) => new Intl.NumberFormat("en-US", { signDisplay: "exceptZero", useGrouping: false, maximumFractionDigits: 1 }).format(Math.abs((d.razon - 1) * 100) >= 10 ? Math.round((d.razon - 1) * 100) : Math.round((d.razon - 1) * 100 * 10) / 10) + "%"',
    );
  });

  it("cells that need cleaning get the celdas line", () => {
    const rows = ROWS.map((row, i) => (i === 0 ? { ...row, ventas: null } : row));
    const code = flat("grid-cartogram", cartogram, {}, rows);
    expect(code).toContain(
      'const celdas = datos.filter((d) => Number.isFinite(d.lon) && Number.isFinite(d.lat) && d.ventas != null && String(d.ventas).trim() !== "" && Number.isFinite(+d.ventas)).map((d) => ({ x: d.lon, y: d.lat, valor: +d.ventas, etiqueta: null }));',
    );
    expect(code).toContain('Plot.cell(celdas, { x: "x", y: "y", fill: "valor",');
  });

  it("without a label: the cell with its title, and the value text without the Plot defaults", () => {
    const code = flat("grid-cartogram", cartogram);
    expect(code).toContain(
      `Plot.cell(datos, { x: "lon", y: "lat", fill: "ventas", inset: 1, stroke: "#ffffff", tip: true, title: (d) => "(" + d.lon + ", " + d.lat + "): " + ${CELL_VALUE} })`,
    );
    expect(code).toContain(`Plot.text(datos, { x: "lon", y: "lat", text: (d) => ${CELL_VALUE}, fontSize: 10, fontWeight: 700, lineWidth: 8, fill: "#0f172a" })`);
    expect(code.match(/Plot\.text\(/g)).toHaveLength(1);
  });

  it("with a label: label text above and a smaller secondary value text", () => {
    const code = flat("grid-cartogram", { ...cartogram, labelColumn: "estado" });
    expect(code).toContain(`title: (d) => d.estado + ": " + ${CELL_VALUE}`);
    expect(code).toContain('Plot.text(datos, { x: "lon", y: "lat", text: "estado", dy: -5, fontSize: 9, fontWeight: 700, lineWidth: 8, fill: "#0f172a" })');
    expect(code).toContain(`text: (d) => ${CELL_VALUE}, dy: 8, fontSize: 8.5, fontWeight: 500, lineWidth: 8, fill: "#475467" })`);
  });

  it("values off removes the value text and moves the label to dy 0 (left out)", () => {
    const code = flat("grid-cartogram", { ...cartogram, labelColumn: "estado" }, { showValues: false });
    expect(code).toContain('Plot.text(datos, { x: "lon", y: "lat", text: "estado", fontSize: 9,');
    expect(code.match(/Plot\.text\(/g)).toHaveLength(1);
    const plain = flat("grid-cartogram", cartogram, { showValues: false });
    expect(plain.match(/Plot\.text\(/g)).toBeNull();
  });

  it("the grid setting does not apply: it stays off", () => {
    expect(flat("grid-cartogram", cartogram, { grid: "on" })).toBe(flat("grid-cartogram", cartogram));
  });

  it("no valid cell is the page's setup error, not code; no rows yet is the generic text", () => {
    const resultOn = (rows: Record<string, unknown>[]) =>
      generateChartCode({
        config: { chartType: CHART_CATALOG.find((candidate) => candidate.id === "grid-cartogram")?.chartType ?? "bar", chartCatalogId: "grid-cartogram", ...cartogram },
        columns: COLUMNS,
        settings: {},
        rows: { canonical: rows, lenient: rows },
      });
    expect(resultOn([{ lon: "x", lat: 1, ventas: 2 }])).toEqual({ kind: "setup", message: new ChartSetupError("grid-columns-invalid").message });
    expect(resultOn([]).kind).toBe("code");
  });
});

describe("link-chart", () => {
  const link = { xColumn: "lat", yColumn: "lon", x2Column: "anio", y2Column: "ventas" };

  it("is off the grid by default and the grid setting can turn it on", () => {
    expect(flat("link-chart", link)).toContain('marginBottom: 36, marginLeft: 36, style: { fontSize: "10px" }, x:');
    expect(flat("link-chart", link, { grid: "on" })).toContain('marginBottom: 36, marginLeft: 36, style: { fontSize: "10px" }, grid: true, x:');
  });

  it("draws the link, the end dot and an optional label", () => {
    const code = flat("link-chart", link);
    expect(code).toContain('Plot.link(datos, { x1: "lat", y1: "lon", x2: "anio", y2: "ventas", stroke: "#94a3b8", strokeOpacity: 0.7 })');
    expect(code).toContain('Plot.dot(datos, { x: "anio", y: "ventas", fill: "#14b8a6", r: 4 })');
    expect(code).not.toContain("Plot.text(");
    const labelled = flat("link-chart", { ...link, labelColumn: "estado", colorColumn: "region" });
    expect(labelled).toContain('Plot.text(datos, { x: "anio", y: "ventas", text: "estado", dx: 8, textAnchor: "start" })');
    expect(labelled).toContain('stroke: "region",');
    expect(labelled).toContain("color: { legend: true, marginLeft: 36 }");
  });

  it("labels the axes with the start columns", () => {
    expect(flat("link-chart", link)).toContain('x: { label: "lat" }, y: { label: "lon" }');
  });
});
