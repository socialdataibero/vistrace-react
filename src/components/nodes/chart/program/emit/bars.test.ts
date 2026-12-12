import { describe, expect, it } from "vitest";
import { CHART_CATALOG } from "@/lib/chartCatalog";
import type { ChartConfig, ColumnInfo } from "@/types/nodes";
import type { ChartSettings } from "../../chartSettings";
import { prepareRows } from "../../sandbox/sandboxProtocol";
import { HELPER_NAMES } from "../helpers/catalog";
import { generateChartCode } from "../generate";

const col = (name: string, type: string): ColumnInfo => ({ name, type, nullable: true });
const COLUMNS = [col("estado", "VARCHAR"), col("ventas", "DOUBLE"), col("region", "VARCHAR"), col("anio", "INTEGER"), col("price", "DOUBLE")];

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
    price: 40 + ((i * 53 + k * 31) % 900),
  })));
}

/** 12 categories: rotated labels that fit at every width. */
const ROWS = rowsOf(12);
/** 30 categories: the labels are thinned by the width. */
const MANY = rowsOf(30);

const COMPACT = 'new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format';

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

const bar = { xColumn: "estado", yColumn: "ventas" };

describe("vertical-bar", () => {
  it("prints the margins, the rotation and the formats as literals, in a fixed order", () => {
    const code = flat("vertical-bar", bar);
    expect(code).toContain(
      `marginBottom: 76, marginLeft: 56, style: { fontSize: "10px" }, grid: true, x: { tickRotate: -45, label: null }, y: { label: "ventas", tickFormat: ${COMPACT} }, marks: [`,
    );
    expect(code).toContain('Plot.barY(datos, Plot.groupX({ y: "sum" }, { x: "estado", y: "ventas", fill: "#14b8a6" }))');
    expect(code).toContain('Plot.tip(datos, Plot.pointerX(Plot.groupX({ y: "sum" }, { x: "estado", y: "ventas" }))), Plot.ruleY([0], { stroke: "#94a3b8" })]');
    expect(code).not.toContain("color: {");
  });

  it("thins the labels by the width only when they do not fit at 340 px, and never for a numeric X", () => {
    expect(flat("vertical-bar", bar)).not.toContain("ticks:");
    expect(flat("vertical-bar", bar, {}, MANY)).toContain(
      "ticks: d3.sort(new Set(datos.map((d) => d.estado))).filter((d, i, a) => i % Math.ceil(a.length / Math.floor((width - 56) / 14)) === 0)",
    );
    expect(flat("vertical-bar", { xColumn: "anio", yColumn: "ventas" }, {}, MANY)).not.toContain("ticks:");
  });

  it("with a text colour: fill by column, tip with fill and the resolved legend", () => {
    const code = flat("vertical-bar", { ...bar, colorColumn: "region" });
    expect(code).toContain('fill: "region"');
    expect(code).toContain('Plot.tip(datos, Plot.pointerX(Plot.groupX({ y: "sum" }, { x: "estado", y: "ventas", fill: "region" })))');
    expect(code).toContain("color: { legend: true, marginLeft: 56 }");
    // More than 8 groups: no legend, and a colour object with nothing else to say is left out.
    const many = flat("vertical-bar", { xColumn: "region", yColumn: "ventas", colorColumn: "estado" });
    expect(many).toContain('fill: "estado"');
    expect(many).not.toContain("color: {");
  });

  it("with a numeric colour the legend is on", () => {
    expect(flat("vertical-bar", { ...bar, colorColumn: "anio" })).toContain("color: { legend: true, marginLeft: 56 }");
  });

  it("the reducer follows the name of Y, and the aggregate setting replaces it everywhere", () => {
    const price = flat("vertical-bar", { xColumn: "estado", yColumn: "price" });
    expect(price).toContain('groupX({ y: "mean" }');
    expect(price).toContain("marginLeft: 44");
    const code = flat("vertical-bar", bar, { aggregate: "max", showValues: true });
    expect(code.match(/y: "max"/g)).toHaveLength(3);
    expect(code).toContain(`text: (v) => ${COMPACT}(d3.max(v))`);
    expect(code).not.toContain('"sum"');
  });

  it("order prints the orden line, the domain, and orden as the base of thinned ticks", () => {
    const code = flat("vertical-bar", { ...bar, colorColumn: "region" }, { order: "asc" });
    expect(code.startsWith("const orden = d3.groupSort(datos, (g) => d3.sum(g, (d) => d.ventas), (d) => d.estado); Plot.plot({")).toBe(true);
    expect(code).toContain("x: { domain: orden, tickRotate: -45, label: null }");
    const many = flat("vertical-bar", { ...bar, colorColumn: "region" }, { order: "asc" }, MANY);
    expect(many).toContain("ticks: orden.filter((d, i, a) => i % Math.ceil(a.length / Math.floor((width - 56) / 14)) === 0)");
  });

  it("values need no colour column and put the text right after the bars", () => {
    expect(flat("vertical-bar", { ...bar, colorColumn: "region" }, { showValues: true })).not.toContain("Plot.text(");
    const code = flat("vertical-bar", bar, { showValues: true });
    expect(code.indexOf("Plot.text(")).toBeGreaterThan(code.indexOf("Plot.barY("));
    expect(code.indexOf("Plot.text(")).toBeLessThan(code.indexOf("Plot.tip("));
    expect(code).toContain(
      `Plot.text(datos, Plot.groupX({ y: "sum", text: (v) => ${COMPACT}(d3.sum(v)) }, { x: "estado", y: "ventas", text: "ventas", dy: -4, lineAnchor: "bottom" }))`,
    );
  });

  it("the X-labels setting gives the rotation, the bottom margin and the tick spacing", () => {
    const horizontal = flat("vertical-bar", bar, { xLabels: "horizontal" });
    expect(horizontal).toContain("marginBottom: 36,");
    expect(horizontal).not.toContain("tickRotate");
    expect(horizontal).toContain("Math.floor((width - 56) / 48)");
    expect(flat("vertical-bar", bar, { xLabels: "diagonal" })).toBe(flat("vertical-bar", bar));
    const vertical = flat("vertical-bar", bar, { xLabels: "vertical" });
    expect(vertical).toContain("marginBottom: 102,");
    expect(vertical).toContain("x: { tickRotate: -90, label: null }");
  });

  it("the grid setting changes only the grid key", () => {
    expect(flat("vertical-bar", bar, { grid: "off" })).toBe(flat("vertical-bar", bar).replace("grid: true, ", ""));
  });
});

describe("horizontal-bar", () => {
  const horizontal = { xColumn: "ventas", yColumn: "estado" };

  it("takes the reducer from the name of X and the margin from the names of Y", () => {
    const code = flat("horizontal-bar", { xColumn: "price", yColumn: "estado" });
    expect(code).toContain('Plot.barX(datos, Plot.groupY({ x: "mean" }, { y: "estado", x: "price", fill: "#14b8a6" }))');
    expect(code).toContain("marginBottom: 36, marginLeft: 110,");
    expect(code).toContain('x: { label: "price" }, y: { label: null, ticks: d3.sort(new Set(datos.map((d) => d.estado)))');
    expect(code).toContain('Plot.ruleX([0], { stroke: "#94a3b8" })');
  });

  it("fills by the colour column with the legend at the left margin", () => {
    const code = flat("horizontal-bar", { ...horizontal, colorColumn: "region" });
    expect(code).toContain('fill: "region"');
    expect(code).toContain("color: { legend: true, marginLeft: 110 }");
  });

  it("order is the domain of Y; values add the right margin and the text mark", () => {
    const code = flat("horizontal-bar", horizontal, { order: "desc", showValues: true });
    expect(code).toContain("const orden = d3.groupSort(datos, (g) => -d3.sum(g, (d) => d.ventas), (d) => d.estado);");
    expect(code).toContain("y: { domain: orden, label: null, ticks: orden.filter(");
    expect(code).toContain("marginRight: 56, marginBottom: 36, marginLeft: 110,");
    expect(code).toContain(
      `Plot.groupY({ x: "sum", text: (v) => ${COMPACT}(d3.sum(v)) }, { y: "estado", x: "ventas", text: "ventas", dx: 4, textAnchor: "start" })`,
    );
  });

  it("thins the names on Y to the height of the frame, a line of 14 px each (32 states do not print over one another)", () => {
    const code = flat("horizontal-bar", horizontal);
    expect(code).toContain("Math.floor((height - 56) / 14)");
    expect(code).not.toContain("Math.floor((width");
  });

  it("has no X-labels setting", () => {
    expect(flat("horizontal-bar", horizontal, { xLabels: "vertical" })).toBe(flat("horizontal-bar", horizontal));
  });
});

describe("grouped-bar", () => {
  const grouped = { yColumn: "ventas", colorColumn: "region", facetColumn: "estado" };

  it("rotates the facets by -45 by default, and the setting replaces it", () => {
    expect(flat("grouped-bar", grouped)).toContain("fx: { tickRotate: -45, label: null }");
    const horizontal = flat("grouped-bar", grouped, { xLabels: "horizontal" });
    expect(horizontal).toContain("fx: { label: null },");
    expect(horizontal).toContain("marginBottom: 36,");
  });

  it("hides the x axis and uses the facet for the bottom margin", () => {
    const code = flat("grouped-bar", grouped);
    expect(code).toContain("x: { axis: null },");
    expect(code).toContain("marginBottom: 76,");
    expect(code).toContain('{ x: "region", y: "ventas", fill: "region", fx: "estado" }');
    expect(code).toContain("Plot.ruleY([0])]");
    expect(code).not.toContain("Plot.tip(");
  });

  it("values carry the facet and apply even with a colour (always present)", () => {
    const code = flat("grouped-bar", grouped, { showValues: true, aggregate: "median" });
    expect(code).toContain(
      `Plot.groupX({ y: "median", text: (v) => ${COMPACT}(d3.median(v)) }, { x: "region", y: "ventas", text: "ventas", fx: "estado", dy: -4, lineAnchor: "bottom" })`,
    );
  });
});

describe("stacked-bar", () => {
  const stacked = { xColumn: "estado", yColumn: "ventas", colorColumn: "region" };

  it("never thins the labels and keeps the default sort", () => {
    expect(flat("stacked-bar", stacked, {}, MANY)).not.toContain("ticks:");
    const code = flat("stacked-bar", stacked);
    expect(code).toContain('fill: "region", sort: { x: "y", reduce: "sum", reverse: true } }');
    expect(code).toContain("marginLeft: 56,");
    expect(code).toContain(`y: { label: "ventas", tickFormat: ${COMPACT} }`);
    expect(code).not.toContain('type: "log"');
  });

  it("a total more than 100 times another gives the log scale", () => {
    const rows = [
      { estado: "A", ventas: 1, region: "Norte" },
      { estado: "B", ventas: 50000, region: "Sur" },
    ];
    expect(flat("stacked-bar", stacked, {}, rows)).toContain('y: { type: "log", label: "ventas"');
  });

  it("order replaces the default sort with the domain", () => {
    const code = flat("stacked-bar", stacked, { order: "desc" });
    expect(code).not.toContain("sort:");
    expect(code).toContain("const orden = d3.groupSort(datos, (g) => -d3.sum(g, (d) => d.ventas), (d) => d.estado);");
    expect(code).toContain("x: { domain: orden,");
  });

  it("has no values setting", () => {
    expect(flat("stacked-bar", stacked, { showValues: true })).toBe(flat("stacked-bar", stacked));
  });
});
