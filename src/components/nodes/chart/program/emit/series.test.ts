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

describe("histogram and temporal-histogram", () => {
  it("histogram: literal margins, the bin spread and the rule", () => {
    const code = flat("histogram", { xColumn: "ventas" });
    expect(code).toContain("marginLeft: 36, marginBottom: 36, grid: true");
    expect(code).toContain('Plot.rectY(datos, { ...Plot.binX({ y: "count" }, { x: valor }), fill: "#14b8a6" })');
    expect(code).toContain("x: { label: valor, tickFormat: formatoDeEje(valor, valores) }");
    expect(code).not.toContain(" y: {");
    expect(code).not.toContain("margenIzquierdo");
  });

  it("temporal-histogram: date format, and thinned labels from the width minus 36 for text X", () => {
    const dated = flat("temporal-histogram", { xColumn: "fecha" });
    // A DATE column may hold text that is not Date.toJSON() text, so it asks for thinned labels too (undefined for Dates).
    expect(dated).toContain("ticks: etiquetasQueCaben(tiempos, anchoDelEje, 0)");
    const text = flat("temporal-histogram", { xColumn: "texto" });
    expect(text).toContain("const anchoDelEje = anchoGrafica - 36;");
    expect(text).toContain("ticks: etiquetasQueCaben(tiempos, anchoDelEje, 0)");
    expect(text).toContain("const filas = conFechas(datos, tiempo);");
    expect(text).toContain("Plot.rectY(filas,");
  });

  it("temporal-histogram with a numeric X uses the number format and thins text values", () => {
    const code = flat("temporal-histogram", { xColumn: "anio" });
    expect(code).toContain("tickFormat: formatoDeEje(tiempo, tiempos)");
    expect(code).toContain("etiquetasQueCaben(tiempos");
  });

  it("histogram without a catalog id keeps the stray Y: margin, label and format", () => {
    const entry = CHART_CATALOG.find((candidate) => candidate.id === "histogram");
    const result = generateChartCode({ config: { chartType: entry?.chartType ?? "histogram", xColumn: "ventas", yColumn: "anio" }, columns: COLUMNS, settings: {} });
    if (result.kind !== "code") throw new Error(result.kind);
    const code = result.code.split(`\n\n// ${t("charts.codegen.rules")}\n`)[0].replace(/\s+/g, " ");
    expect(code).toContain("const valoresY = columna(datos, ejeY);");
    expect(code).toContain("const margenIzquierdo = margenParaCifras(valoresY);");
    expect(code).toContain("marginLeft: margenIzquierdo");
    expect(code).toContain("y: { label: ejeY, tickFormat: formatoDeEje(ejeY, valoresY) }");
    // With the catalog id the picker sets, the Y is cleared and none of this exists.
    expect(flat("histogram", { xColumn: "ventas", yColumn: "anio" })).not.toContain("ejeY");
  });

  it("only the grid setting applies", () => {
    expect(flat("histogram", { xColumn: "ventas" }, { grid: "off", order: "desc", showValues: true })).toBe(
      flat("histogram", { xColumn: "ventas" }).replace("grid: true,", "grid: false,"),
    );
  });
});

describe("line-chart, multi-series-line and area-chart", () => {
  const line = { xColumn: "fecha", yColumn: "ventas" };

  it("line: one mark with the base colour or the colour column", () => {
    expect(flat("line-chart", line)).toContain('Plot.line(filas, { x: tiempo, y: valor, stroke: "#14b8a6" })');
    expect(flat("line-chart", { ...line, colorColumn: "region" })).toContain("Plot.line(filas, { x: tiempo, y: valor, stroke: color })");
  });

  it("multi-series-line strokes by the series and keeps the legend rule", () => {
    const code = flat("multi-series-line", { ...line, colorColumn: "region" });
    expect(code).toContain("const serie = \"region\";");
    expect(code).toContain("const series = columna(filas, serie);");
    expect(code).toContain("stroke: serie");
    expect(code).toContain("color: { legend: mostrarLeyenda(series), marginLeft: margenIzquierdo }");
  });

  it("area: the area, then the line in the strong base colour", () => {
    const code = flat("area-chart", line);
    expect(code).toContain('Plot.areaY(filas, { x: tiempo, y: valor, fill: "#14b8a6" }), Plot.line(filas, { x: tiempo, y: valor, stroke: "#0d9488" })');
    const coloured = flat("area-chart", { ...line, colorColumn: "region" });
    expect(coloured).toContain("fill: color }), Plot.line(filas, { x: tiempo, y: valor, stroke: color })");
  });

  it("the bottom margin is the literal 36 and the grid is a setting", () => {
    expect(flat("line-chart", line, { grid: "off" })).toContain("marginBottom: 36, grid: false");
  });
});
