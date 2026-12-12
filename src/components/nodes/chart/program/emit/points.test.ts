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

describe("scatterplot and bubble-chart", () => {
  const scatter = { xColumn: "anio", yColumn: "ventas" };

  it("scatterplot: one dot mark, the number formats and the margin as literals", () => {
    const code = flat("scatterplot", scatter);
    expect(code).toContain('Plot.dot(datos, { x: "anio", y: "ventas", fill: "#14b8a6" })');
    expect(code).toContain("marginBottom: 36, marginLeft: 56,");
    expect(code).toContain(`x: { label: "anio", tickFormat: ${WHOLE} }, y: { label: "ventas", tickFormat: ${COMPACT} }`);
    expect(code).not.toContain("ticks:");
  });

  it("scatterplot with text dates in X converts them in filas and formats them", () => {
    const code = flat("scatterplot", { xColumn: "texto", yColumn: "ventas" });
    expect(code).toContain('const filas = datos.map((d) => ({ ...d, texto: d.texto == null ? d.texto : new Date(d.texto.replace(" ", "T") + "Z") }));');
    expect(code).toContain('x: { label: "texto", tickFormat: new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", month: "short", year: "numeric" }).format }');
    expect(code).toContain('Plot.dot(filas, { x: "texto", y: "ventas", fill: "#14b8a6" })');
  });

  it("bubble-chart adds the size", () => {
    const code = flat("bubble-chart", { ...scatter, sizeColumn: "tam", colorColumn: "region" });
    expect(code).toContain('Plot.dot(datos, { x: "anio", y: "ventas", fill: "region", r: "tam" })');
    expect(code).toContain("color: { legend: true, marginLeft: 56 }");
  });
});

describe("dot-comparison", () => {
  const dot = { xColumn: "estado", yColumn: "ventas" };

  it("draws the points line with the fixed field names, baseline first", () => {
    const code = flat("dot-comparison", dot);
    expect(code.startsWith(
      'const puntos = d3.rollups(datos, (v) => ({ categoria: v[0].estado, valor: d3.sum(v, (d) => d.ventas) }), (d) => d.estado).map(([, punto]) => punto); Plot.plot({',
    )).toBe(true);
    expect(code).toContain('marks: [Plot.ruleY([0]), Plot.dot(puntos, { x: "categoria", y: "valor", fill: "#14b8a6" })');
    expect(code).toContain('Plot.tip(puntos, Plot.pointerX({ x: "categoria", y: "valor" }))');
  });

  it("with a colour: the group field, the key with the group and the legend", () => {
    const code = flat("dot-comparison", { ...dot, colorColumn: "region" });
    expect(code).toContain('(v) => ({ categoria: v[0].estado, valor: d3.sum(v, (d) => d.ventas), grupo: v[0].region }), (d) => d.estado + "__" + d.region');
    expect(code).toContain('Plot.dot(puntos, { x: "categoria", y: "valor", fill: "grupo" })');
    expect(code).toContain('Plot.pointerX({ x: "categoria", y: "valor", fill: "grupo" })');
    expect(code).toContain("color: { legend: true, marginLeft: 56 }");
  });

  it("order is computed over the points; values add a text mark after the dots", () => {
    const code = flat("dot-comparison", { ...dot, colorColumn: "region" }, { order: "desc", showValues: true, aggregate: "mean" });
    expect(code).toContain("valor: d3.mean(v, (d) => d.ventas)");
    expect(code).toContain("const orden = d3.groupSort(puntos, (g) => -d3.sum(g, (d) => d.valor), (d) => d.categoria);");
    expect(code).toContain("x: { domain: orden, tickRotate: -45, label: null }");
    expect(code).toContain(`Plot.text(puntos, { x: "categoria", y: "valor", text: (d) => ${COMPACT}(d.valor), dy: -8 })`);
    expect(code.indexOf("Plot.text(")).toBeGreaterThan(code.indexOf("Plot.dot("));
    const many = flat("dot-comparison", { ...dot, colorColumn: "region" }, { order: "desc" }, MANY);
    expect(many).toContain("ticks: orden.filter((d, i, a) => i % Math.ceil(a.length / Math.floor((width - 56) / 14)) === 0)");
  });
});

describe("beeswarm", () => {
  it("dodges along Y with the whitelisted anchor as the first argument", () => {
    expect(flat("beeswarm", { xColumn: "ventas" })).toContain('Plot.dot(datos, Plot.dodgeY("middle", { x: "ventas", fill: "#14b8a6" }))');
    expect(flat("beeswarm", { xColumn: "ventas", beeswarmAnchor: "top" })).toContain('Plot.dodgeY("top", {');
    expect(flat("beeswarm", { xColumn: "ventas", beeswarmAnchor: "evil" as never })).toContain('Plot.dodgeY("middle", {');
  });

  it("numeric colour: the greens scheme; text colour: the resolved legend with the literal margin", () => {
    expect(flat("beeswarm", { xColumn: "ventas", colorColumn: "anio" })).toContain('color: { scheme: "greens", legend: true }');
    const text = flat("beeswarm", { xColumn: "ventas", colorColumn: "region" });
    expect(text).toContain("color: { legend: true, marginLeft: 36 }");
    expect(text).toContain("marginBottom: 36, marginLeft: 36,");
  });

  it("an unknown colour type shows the legend", () => {
    expect(flat("beeswarm", { xColumn: "ventas", colorColumn: "otra" })).toContain("color: { legend: true, marginLeft: 36 }");
  });
});

describe("box-plot", () => {
  it("draws boxY and the category labels", () => {
    const code = flat("box-plot", { xColumn: "estado", yColumn: "ventas" });
    expect(code).toContain('Plot.boxY(datos, { x: "estado", y: "ventas" })');
    expect(code).toContain('x: { tickRotate: -45, label: "estado" }');
    expect(flat("box-plot", { xColumn: "estado", yColumn: "ventas" }, {}, MANY)).toContain(
      'x: { tickRotate: -45, label: "estado", ticks: d3.sort(new Set(datos.map((d) => d.estado))).filter(',
    );
  });

  it("a numeric X has no ticks; the X-labels setting applies", () => {
    expect(flat("box-plot", { xColumn: "anio", yColumn: "ventas" }, {}, MANY)).not.toContain("ticks:");
    expect(flat("box-plot", { xColumn: "estado", yColumn: "ventas" }, { xLabels: "horizontal" })).toContain('x: { label: "estado", ticks:');
    expect(flat("box-plot", { xColumn: "estado", yColumn: "ventas" }, { xLabels: "vertical" })).toContain('x: { tickRotate: -90, label: "estado" }');
  });
});

describe("faceted-dodge", () => {
  const faceted = { xColumn: "ventas", facetColumn: "estado" };

  it("always has a colour option; without a colour column the legend shows the facets", () => {
    const code = flat("faceted-dodge", faceted);
    expect(code).toContain("color: { legend: true, marginLeft: 56 }");
    expect(code).toContain('Plot.dot(datos, Plot.dodgeX("middle", { fx: "estado", y: "ventas", fill: "estado" }))');
    expect(code).toContain("fx: { tickRotate: -45, label: null }, x: { axis: null },");
    expect(code).toContain("marginBottom: 76,");
  });

  it("with a text colour the dots take its colour", () => {
    const code = flat("faceted-dodge", { ...faceted, colorColumn: "region" });
    expect(code).toContain("color: { legend: true, marginLeft: 56 }");
    expect(code).toContain('fill: "region" }');
  });
});

describe("barcode-strip-plot", () => {
  it("simple mode: no Y, literal margin and one mark", () => {
    const code = flat("barcode-strip-plot", { xColumn: "ventas" });
    expect(code).toContain("marginBottom: 36, marginLeft: 36,");
    expect(code).toContain('marks: [Plot.tickX(datos, { x: "ventas", stroke: "#14b8a6" })]');
    expect(code).not.toContain(" y: {");
  });

  it("simple mode with a numeric Y still measures the names", () => {
    const code = flat("barcode-strip-plot", { xColumn: "ventas", yColumn: "anio" });
    expect(code).toContain("marginLeft: 52,");
    expect(code).toContain('Plot.tickX(datos, { x: "ventas", stroke: "#14b8a6" })');
    expect(code).not.toContain("domain:");
  });

  it("category mode: the domain in order of appearance and a tick of the base colour", () => {
    const code = flat("barcode-strip-plot", { xColumn: "ventas", yColumn: "estado" });
    expect(code).toContain("y: { domain: new Set(datos.map((d) => d.estado)), reverse: true, label: null }");
    expect(code).toContain('Plot.tickX(datos, { x: "ventas", y: "estado", stroke: "#14b8a6" })');
    // A colour column equal to Y, or a numeric one, does not change the mode.
    expect(flat("barcode-strip-plot", { xColumn: "ventas", yColumn: "estado", colorColumn: "estado" })).toBe(code);
    expect(flat("barcode-strip-plot", { xColumn: "ventas", yColumn: "estado", colorColumn: "anio" })).toBe(code);
  });

  it("group mode: the legend rule decides the colour and the zero rule", () => {
    const code = flat("barcode-strip-plot", { xColumn: "ventas", yColumn: "estado", colorColumn: "region" });
    expect(code).toContain("color: { legend: true, marginLeft: 110 }");
    expect(code).toContain('marks: [Plot.ruleX([0], { stroke: "#94a3b8" }), Plot.tickX(datos, { x: "ventas", y: "estado", stroke: "region" })]');
    // More than 8 groups: no legend, no rule, the base colour.
    const many = flat("barcode-strip-plot", { xColumn: "ventas", yColumn: "region", colorColumn: "estado" });
    expect(many).toContain('marks: [Plot.tickX(datos, { x: "ventas", y: "region", stroke: "#14b8a6" })]');
    expect(many).not.toContain("color: {");
  });

  it("the grid is only at the top level, and the setting off removes it", () => {
    const on = flat("barcode-strip-plot", { xColumn: "ventas" });
    const off = flat("barcode-strip-plot", { xColumn: "ventas" }, { grid: "off" });
    expect(on).toContain('style: { fontSize: "10px" }, grid: true, x: { label: "ventas",');
    expect(on.match(/grid/g)).toHaveLength(1);
    expect(off).toBe(on.replace("grid: true, ", ""));
  });
});
