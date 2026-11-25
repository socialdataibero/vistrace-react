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

describe("scatterplot and bubble-chart", () => {
  const scatter = { xColumn: "anio", yColumn: "ventas" };

  it("scatterplot: one dot mark, numeric X still asks for thinned ticks", () => {
    const code = flat("scatterplot", scatter);
    expect(code).toContain('Plot.dot(datos, { x: ejeX, y: ejeY, fill: "#14b8a6" })');
    expect(code).toContain("const valoresX = columna(datos, ejeX);");
    expect(code).toContain("const valoresY = columna(datos, ejeY);");
    expect(code).toContain("margenParaCifras(valoresY)");
    expect(code).toContain("ticks: etiquetasQueCaben(valoresX, anchoDelEje, 0)");
  });

  it("scatterplot with a text X parses dates, formats them and thins the labels", () => {
    const code = flat("scatterplot", { xColumn: "texto", yColumn: "ventas" });
    expect(code).toContain("const filas = conFechas(datos, ejeX);");
    expect(code).toContain("tickFormat: formatoDeEje(ejeX, valoresX)");
    expect(code).toContain("ticks: etiquetasQueCaben(valoresX, anchoDelEje, 0)");
  });

  it("bubble-chart adds the size", () => {
    const code = flat("bubble-chart", { ...scatter, sizeColumn: "tam", colorColumn: "region" });
    expect(code).toContain("Plot.dot(datos, { x: ejeX, y: ejeY, fill: color, r: tamano })");
    expect(code).toContain('const tamano = "tam";');
    expect(code).toContain("color: { legend: mostrarLeyenda(colores), marginLeft: margenIzquierdo }");
  });
});

describe("dot-comparison", () => {
  const dot = { xColumn: "estado", yColumn: "ventas" };

  it("draws precomputed points with the literal field names", () => {
    const code = flat("dot-comparison", dot);
    expect(code).toContain('const puntos = resumirPorCategoria(datos, categoria, valor, "sum");');
    expect(code).toContain('Plot.ruleY([0]), Plot.dot(puntos, { x: "categoria", y: "valor", fill: "#14b8a6" })');
    expect(code).toContain('Plot.tip(puntos, Plot.pointerX({ x: "categoria", y: "valor" }))');
  });

  it("with a colour: the group field, the colour argument and the legend", () => {
    const code = flat("dot-comparison", { ...dot, colorColumn: "region" });
    expect(code).toContain('resumirPorCategoria(datos, categoria, valor, "sum", color)');
    expect(code).toContain('fill: "grupo" })');
    expect(code).toContain('Plot.pointerX({ x: "categoria", y: "valor", fill: "grupo" })');
    expect(code).toContain("legend: mostrarLeyenda(colores)");
  });

  it("order is computed over the points; values add a text mark after the dots", () => {
    const code = flat("dot-comparison", { ...dot, colorColumn: "region" }, { order: "desc", showValues: true, aggregate: "mean" });
    expect(code).toContain('const orden = ordenPorValor(puntos, "categoria", "valor", "max", "desc", "grupo");');
    expect(code).toContain('const textoDePunto = textoDelPunto(formatoDeValor(valor, valores));');
    expect(code).toContain('Plot.text(puntos, { x: "categoria", y: "valor", text: textoDePunto, dy: -8 })');
    expect(code).toContain('resumirPorCategoria(datos, categoria, valor, "mean", color)');
    expect(code).toContain("etiquetasQueCaben(categorias, anchoDelEje, giro, orden)");
  });
});

describe("beeswarm", () => {
  it("dodges along Y with the whitelisted anchor", () => {
    expect(flat("beeswarm", { xColumn: "ventas" })).toContain('Plot.dodgeY({ x: valor, fill: "#14b8a6", anchor: "middle" })');
    expect(flat("beeswarm", { xColumn: "ventas", beeswarmAnchor: "top" })).toContain('anchor: "top"');
    expect(flat("beeswarm", { xColumn: "ventas", beeswarmAnchor: "evil" as never })).toContain('anchor: "middle"');
  });

  it("numeric colour: the greens scheme; text colour: the legend rule with the literal margin", () => {
    expect(flat("beeswarm", { xColumn: "ventas", colorColumn: "anio" })).toContain('color: { scheme: "greens", legend: true }');
    const text = flat("beeswarm", { xColumn: "ventas", colorColumn: "region" });
    expect(text).toContain("color: { legend: mostrarLeyenda(colores), marginLeft: 36 }");
    expect(text).toContain("marginLeft: 36, marginBottom: 36");
  });

  it("an unknown colour type shows the legend as the literal true", () => {
    expect(flat("beeswarm", { xColumn: "ventas", colorColumn: "otra" })).toContain("color: { legend: true, marginLeft: 36 }");
  });
});

describe("box-plot", () => {
  it("draws boxY and the category labels", () => {
    const code = flat("box-plot", { xColumn: "estado", yColumn: "ventas" });
    expect(code).toContain("Plot.boxY(datos, { x: categoria, y: valor })");
    expect(code).toContain("x: { tickRotate: giro, label: categoria, tickFormat: formatoDeEje(categoria, categorias), ticks: etiquetasQueCaben(categorias, anchoDelEje, giro) }");
  });

  it("a numeric X has no ticks; the X-labels setting applies", () => {
    expect(flat("box-plot", { xColumn: "anio", yColumn: "ventas" })).not.toContain("etiquetasQueCaben");
    expect(flat("box-plot", { xColumn: "estado", yColumn: "ventas" }, { xLabels: "diagonal" })).toContain("const giro = -45;");
  });
});

describe("faceted-dodge", () => {
  const faceted = { xColumn: "ventas", facetColumn: "estado" };

  it("always has a colour option; without a colour column the legend shows the facets", () => {
    const code = flat("faceted-dodge", faceted);
    expect(code).toContain("color: { legend: true, marginLeft: margenIzquierdo }");
    expect(code).toContain('Plot.dodgeX("middle", { fx: grupo, y: valor, fill: grupo })');
    expect(code).toContain("fx: { label: null, tickRotate: giro }");
    expect(code).toContain("x: { axis: null }");
    expect(code).toContain("const giro = giroAutomatico(grupos);");
    expect(code).toContain("marginBottom: margenParaEtiquetas(grupos, giro)");
  });

  it("with a text colour the legend is a rule and the dots take its colour", () => {
    const code = flat("faceted-dodge", { ...faceted, colorColumn: "region" });
    expect(code).toContain("color: { legend: mostrarLeyenda(colores), marginLeft: margenIzquierdo }");
    expect(code).toContain("fill: color }");
  });
});

describe("barcode-strip-plot", () => {
  it("simple mode: no Y, literal margin and one mark", () => {
    const code = flat("barcode-strip-plot", { xColumn: "ventas" });
    expect(code).toContain("marginLeft: 36, marginBottom: 36");
    expect(code).toContain('Plot.tickX(datos, { x: valor, stroke: "#14b8a6" })');
    expect(code).not.toContain(" y: {");
    expect(code).not.toContain("porGrupo");
  });

  it("simple mode with a numeric Y still measures the names", () => {
    const code = flat("barcode-strip-plot", { xColumn: "ventas", yColumn: "anio" });
    expect(code).toContain("const margenIzquierdo = margenParaNombres(categorias);");
    expect(code).toContain('Plot.tickX(datos, { x: valor, stroke: "#14b8a6" })');
    expect(code).not.toContain("domain: unicos");
  });

  it("category mode: ordered domain and a coloured tick of the base colour", () => {
    const code = flat("barcode-strip-plot", { xColumn: "ventas", yColumn: "estado" });
    expect(code).toContain("y: { domain: unicos(categorias), reverse: true, label: null, tickFormat: formatoDeEje(categoria, categorias) }");
    expect(code).toContain('Plot.tickX(datos, { x: valor, y: categoria, stroke: "#14b8a6" })');
    // A colour column equal to Y, or a numeric one, does not change the mode.
    expect(flat("barcode-strip-plot", { xColumn: "ventas", yColumn: "estado", colorColumn: "estado" })).toBe(code);
    expect(flat("barcode-strip-plot", { xColumn: "ventas", yColumn: "estado", colorColumn: "anio" })).toBe(code);
  });

  it("run-time mode: the legend rule decides the colour and the zero rule", () => {
    const code = flat("barcode-strip-plot", { xColumn: "ventas", yColumn: "estado", colorColumn: "region" });
    expect(code).toContain("const grupos = columna(datos, grupo);");
    expect(code).toContain("const porGrupo = mostrarLeyenda(grupos);");
    expect(code).toContain("color: { legend: porGrupo, marginLeft: margenIzquierdo }");
    expect(code).toContain('porGrupo ? Plot.ruleX([0], { stroke: "#94a3b8" }) : null');
    expect(code).toContain('stroke: porGrupo ? grupo : "#14b8a6"');
  });

  it("the grid setting off removes the grid of X as well", () => {
    const on = flat("barcode-strip-plot", { xColumn: "ventas" });
    const off = flat("barcode-strip-plot", { xColumn: "ventas" }, { grid: "off" });
    expect(on).toContain("x: { grid: true, label: valor");
    expect(off).toContain("grid: false,");
    expect(off).toContain("x: { label: valor");
    expect(off).not.toContain("grid: true");
  });
});
