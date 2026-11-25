import { describe, expect, it } from "vitest";
import { t } from "@/i18n";
import { CHART_CATALOG } from "@/lib/chartCatalog";
import type { ChartConfig, ColumnInfo } from "@/types/nodes";
import type { ChartSettings } from "../../chartSettings";
import { generateChartCode } from "../generate";

const col = (name: string, type: string): ColumnInfo => ({ name, type, nullable: true });
const COLUMNS = [col("estado", "VARCHAR"), col("ventas", "DOUBLE"), col("region", "VARCHAR"), col("anio", "INTEGER"), col("fecha", "DATE"), col("texto", "VARCHAR"), col("lat", "DOUBLE"), col("lon", "DOUBLE"), col("tam", "INTEGER")];

/** The program without helpers, on one line per statement part, so layout never matters. */
function flat(chart: string, fields: Partial<ChartConfig>, settings: ChartSettings = {}, columns: ColumnInfo[] = COLUMNS): string {
  const entry = CHART_CATALOG.find((candidate) => candidate.id === chart);
  const result = generateChartCode({ config: { chartType: entry?.chartType ?? "bar", chartCatalogId: chart, ...fields }, columns, settings });
  if (result.kind !== "code") throw new Error(`No code: ${result.kind}`);
  return result.code
    .split(`\n\n// ${t("charts.codegen.rules")}\n`)[0]
    .replace(/\s+/g, " ")
    .replace(/([(\[]) /g, "$1")
    .replace(/ ([)\]])/g, "$1");
}

describe("heatmap", () => {
  const heatmap = { xColumn: "estado", yColumn: "region" };

  it("without a colour column counts the rows", () => {
    const code = flat("heatmap", heatmap);
    expect(code).toContain('color: { zero: true, scheme: "blues", legend: true, label: "count" }');
    expect(code).toContain('Plot.cell(datos, Plot.group({ fill: "count" }, { x: ejeX, y: ejeY, fill: "count", inset: 0.5, sort: { y: "fill" } }))');
    expect(code).not.toContain("const valores =");
  });

  it("with a colour column: median by default, and the aggregate setting replaces it", () => {
    const code = flat("heatmap", { ...heatmap, colorColumn: "ventas" });
    expect(code).toContain('Plot.group({ fill: "median" }, { x: ejeX, y: ejeY, fill: valor, inset: 0.5, sort: { y: "fill" } })');
    expect(code).toContain('color: { zero: true, scheme: "blues", legend: true, label: valor, tickFormat: formatoDeNumeros(valor, valores) }');
    expect(flat("heatmap", { ...heatmap, colorColumn: "ventas" }, { aggregate: "min" })).toContain('Plot.group({ fill: "min" }');
  });

  it("the aggregate setting is ignored without a colour column", () => {
    expect(flat("heatmap", heatmap, { aggregate: "max" })).toBe(flat("heatmap", heatmap));
  });

  it("measures the names of Y, rotates and thins the labels of X", () => {
    const code = flat("heatmap", heatmap);
    expect(code).toContain("const margenIzquierdo = margenParaNombres(valoresY);");
    expect(code).toContain("const giro = giroAutomatico(valoresX);");
    expect(code).toContain("ticks: etiquetasQueCaben(valoresX, anchoDelEje, giro)");
    expect(code).toContain("y: { label: null, tickFormat: formatoDeEje(ejeY, valoresY) }");
    // A numeric-typed X can still hold text (UNION, ENUM): the helper thins it and leaves real numbers alone.
    expect(flat("heatmap", { xColumn: "anio", yColumn: "region" })).toContain("etiquetasQueCaben");
    expect(flat("heatmap", heatmap, { xLabels: "vertical" })).toContain("const giro = -90;");
  });
});

describe("grid-cartogram", () => {
  const cartogram = { xColumn: "lon", yColumn: "lat", colorColumn: "ventas" };

  it("builds the cells and the ratio test, with fixed margins and hidden axes", () => {
    const code = flat("grid-cartogram", cartogram);
    expect(code).toContain("const celdas = celdasDelCartograma(datos, cuadriculaX, cuadriculaY, valor);");
    expect(code).toContain("const razon = esRazon(celdas);");
    expect(code).toContain('const valoresDeCeldas = columna(celdas, "valor");');
    expect(code).toContain("marginLeft: 12, marginBottom: 12, marginTop: 12, marginRight: 12, grid: false");
    expect(code).toContain("x: { axis: null }, y: { axis: null }");
    expect(code).toContain('type: "diverging-log", pivot: 1, scheme: "PiYG"');
    expect(code).toContain('scheme: "blues"');
  });

  it("without a label: the cell and the value text at dy 0", () => {
    const code = flat("grid-cartogram", cartogram);
    expect(code).toContain('Plot.cell(celdas, { x: "x", y: "y", fill: "valor", inset: 1, stroke: "#ffffff", strokeWidth: 1, tip: true, title: tituloDeCelda(razon) })');
    expect(code).toContain('text: textoDeCelda(razon), dy: 0, fontSize: 10, fontWeight: 700');
    expect(code).toContain('fill: "#0f172a" })');
    expect(code.match(/Plot\.text\(/g)).toHaveLength(1);
  });

  it("with a label: label text above and a smaller secondary value text", () => {
    const code = flat("grid-cartogram", { ...cartogram, labelColumn: "estado" });
    expect(code).toContain("celdasDelCartograma(datos, cuadriculaX, cuadriculaY, valor, etiqueta)");
    expect(code).toContain('text: "etiqueta", dy: -5, fontSize: 9, fontWeight: 700');
    expect(code).toContain('text: textoDeCelda(razon), dy: 8, fontSize: 8.5, fontWeight: 500');
    expect(code).toContain('fill: "#475467" })');
  });

  it("values off removes the value text and moves the label to dy 0", () => {
    const code = flat("grid-cartogram", { ...cartogram, labelColumn: "estado" }, { showValues: false });
    expect(code).not.toContain("textoDeCelda");
    expect(code).toContain('text: "etiqueta", dy: 0,');
    expect(code.match(/Plot\.text\(/g)).toHaveLength(1);
    const plain = flat("grid-cartogram", cartogram, { showValues: false });
    expect(plain.match(/Plot\.text\(/g)).toBeNull();
  });

  it("the grid setting does not apply: it stays off", () => {
    expect(flat("grid-cartogram", cartogram, { grid: "on" })).toBe(flat("grid-cartogram", cartogram));
  });
});

describe("link-chart", () => {
  const link = { xColumn: "lat", yColumn: "lon", x2Column: "anio", y2Column: "ventas" };

  it("is off the grid by default and the grid setting can turn it on", () => {
    expect(flat("link-chart", link)).toContain("marginBottom: 36, grid: false");
    expect(flat("link-chart", link, { grid: "on" })).toContain("marginBottom: 36, grid: true");
  });

  it("draws the link, the end dot and an optional label", () => {
    const code = flat("link-chart", link);
    expect(code).toContain('Plot.link(datos, { x1: inicioX, y1: inicioY, x2: finX, y2: finY, stroke: "#94a3b8", strokeOpacity: 0.7 })');
    expect(code).toContain('Plot.dot(datos, { x: finX, y: finY, fill: "#14b8a6", r: 4 })');
    expect(code).not.toContain("Plot.text(");
    const labelled = flat("link-chart", { ...link, labelColumn: "estado", colorColumn: "region" });
    expect(labelled).toContain('Plot.text(datos, { x: finX, y: finY, text: etiqueta, dx: 8, textAnchor: "start" })');
    expect(labelled).toContain("stroke: color,");
    expect(labelled).toContain("color: { legend: mostrarLeyenda(colores), marginLeft: margenIzquierdo }");
  });

  it("reads the values of the start columns", () => {
    const code = flat("link-chart", link);
    expect(code).toContain("const valoresX = columna(datos, inicioX);");
    expect(code).toContain("const valoresY = columna(datos, inicioY);");
    expect(code).toContain("margenParaCifras(valoresY)");
  });
});
