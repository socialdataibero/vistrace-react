import { describe, expect, it } from "vitest";
import { t } from "@/i18n";
import { CHART_CATALOG } from "@/lib/chartCatalog";
import type { ChartConfig, ColumnInfo } from "@/types/nodes";
import type { ChartSettings } from "../../chartSettings";
import { generateChartCode } from "../generate";

const col = (name: string, type: string): ColumnInfo => ({ name, type, nullable: true });
const COLUMNS = [col("estado", "VARCHAR"), col("ventas", "DOUBLE"), col("region", "VARCHAR"), col("anio", "INTEGER"), col("price", "DOUBLE")];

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

const bar = { xColumn: "estado", yColumn: "ventas" };

describe("vertical-bar", () => {
  it("emits the auto section and the options in the contract order", () => {
    const code = flat("vertical-bar", bar);
    const order = ["const categorias =", "const valores =", "const margenIzquierdo =", "const anchoDelEje =", "const giro ="].map((part) => code.indexOf(part));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(order.every((position) => position > 0)).toBe(true);
    expect(code).toContain("marginBottom: margenParaEtiquetas(categorias, giro)");
    expect(code).toContain("y: { label: valor, tickFormat: formatoDeEje(valor, valores) }");
    expect(code).not.toContain("color: {");
  });

  it("thins the labels unless X is numeric", () => {
    expect(flat("vertical-bar", bar)).toContain("ticks: etiquetasQueCaben(categorias, anchoDelEje, giro)");
    const numeric = flat("vertical-bar", { xColumn: "anio", yColumn: "ventas" });
    expect(numeric).not.toContain("etiquetasQueCaben");
    expect(numeric).not.toContain("anchoDelEje");
  });

  it("with a text colour: fill by column, tip with fill, legend rule and the array", () => {
    const code = flat("vertical-bar", { ...bar, colorColumn: "region" });
    expect(code).toContain('const color = "region";');
    expect(code).toContain("const colores = columna(datos, color);");
    expect(code.indexOf("const colores")).toBeGreaterThan(code.indexOf("const valores"));
    expect(code).toContain("fill: color");
    expect(code).toContain("Plot.tip(datos, Plot.pointerX(Plot.groupX({ y: \"sum\" }, { x: categoria, y: valor, fill: color })))");
    expect(code).toContain("color: { legend: mostrarLeyenda(colores), marginLeft: margenIzquierdo }");
  });

  it("with a numeric colour the legend is the literal true and no array is made", () => {
    const code = flat("vertical-bar", { ...bar, colorColumn: "anio" });
    expect(code).toContain("color: { legend: true, marginLeft: margenIzquierdo }");
    expect(code).not.toContain("const colores");
  });

  it("the reducer follows the name of Y, and the aggregate setting replaces it everywhere", () => {
    expect(flat("vertical-bar", { xColumn: "estado", yColumn: "price" })).toContain('groupX({ y: "mean" }');
    const code = flat("vertical-bar", bar, { aggregate: "max", showValues: true });
    expect(code.match(/y: "max"/g)).toHaveLength(3);
    expect(code).toContain('textoDelValor("max"');
    expect(code).not.toContain('"sum"');
  });

  it("order adds the domain, the order argument of the ticks and the colour argument", () => {
    const code = flat("vertical-bar", { ...bar, colorColumn: "region" }, { order: "asc" });
    expect(code).toContain('const orden = ordenPorValor(datos, categoria, valor, "sum", "asc", color);');
    expect(code).toContain("x: { domain: orden, tickRotate: giro");
    expect(code).toContain("etiquetasQueCaben(categorias, anchoDelEje, giro, orden)");
  });

  it("values need no colour column and put the text right after the bars", () => {
    const withColour = flat("vertical-bar", { ...bar, colorColumn: "region" }, { showValues: true });
    expect(withColour).not.toContain("textoDeBarra");
    const code = flat("vertical-bar", bar, { showValues: true });
    expect(code.indexOf("Plot.text(")).toBeGreaterThan(code.indexOf("Plot.barY("));
    expect(code.indexOf("Plot.text(")).toBeLessThan(code.indexOf("Plot.tip("));
    expect(code).toContain('Plot.groupX({ y: "sum", text: textoDeBarra }, { x: categoria, y: valor, text: valor, dy: -4, lineAnchor: "bottom" })');
  });

  it("the X-labels setting is a literal that feeds margins and ticks", () => {
    for (const [setting, literal] of [["horizontal", 0], ["diagonal", -45], ["vertical", -90]] as const) {
      const code = flat("vertical-bar", bar, { xLabels: setting });
      expect(code).toContain(`const giro = ${literal};`);
      expect(code).not.toContain("giroAutomatico(");
      expect(code).toContain("margenParaEtiquetas(categorias, giro)");
    }
  });

  it("the grid setting changes only the grid key", () => {
    expect(flat("vertical-bar", bar, { grid: "off" })).toBe(flat("vertical-bar", bar).replace("grid: true,", "grid: false,"));
  });
});

describe("horizontal-bar", () => {
  const horizontal = { xColumn: "ventas", yColumn: "estado" };

  it("takes the reducer from the name of X and the margin from the names of Y", () => {
    const code = flat("horizontal-bar", { xColumn: "price", yColumn: "estado" });
    expect(code).toContain('Plot.barX(datos, Plot.groupY({ x: "mean" }, { y: categoria, x: valor, fill: "#14b8a6" }))');
    expect(code).toContain("const margenIzquierdo = margenParaNombres(categorias);");
    expect(code).toContain("marginBottom: 36");
    expect(code).toContain("Plot.ruleX([0], { stroke: \"#94a3b8\" })");
  });

  it("emits the arrays in the order valores, categorias, colores", () => {
    const code = flat("horizontal-bar", { ...horizontal, colorColumn: "region" });
    const order = ["const valores", "const categorias", "const colores"].map((part) => code.indexOf(part));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(code).toContain("fill: color");
  });

  it("order is the domain of Y; values add the right margin and the text mark", () => {
    const code = flat("horizontal-bar", horizontal, { order: "desc", showValues: true });
    expect(code).toContain('const orden = ordenPorValor(datos, categoria, valor, "sum", "desc");');
    expect(code).toContain("y: { domain: orden, label: null");
    expect(code).toContain("marginBottom: 36, marginRight: 56, grid: true");
    expect(code).toContain('Plot.groupY({ x: "sum", text: textoDeBarra }, { y: categoria, x: valor, text: valor, dx: 4, textAnchor: "start" })');
    expect(code).not.toContain("ticks:");
  });

  it("has no X-labels setting", () => {
    expect(flat("horizontal-bar", horizontal, { xLabels: "vertical" })).toBe(flat("horizontal-bar", horizontal));
  });
});

describe("grouped-bar", () => {
  const grouped = { yColumn: "ventas", colorColumn: "region", facetColumn: "estado" };

  it("has the literal -45 as its automatic rotation, and the setting replaces it", () => {
    expect(flat("grouped-bar", grouped)).toContain("const giro = -45;");
    expect(flat("grouped-bar", grouped, { xLabels: "horizontal" })).toContain("const giro = 0;");
  });

  it("hides the x axis and uses the facet for the bottom margin", () => {
    const code = flat("grouped-bar", grouped);
    expect(code).toContain("x: { axis: null, label: null }");
    expect(code).toContain("marginBottom: margenParaEtiquetas(grupos, giro)");
    expect(code).toContain("fx: { label: null, tickRotate: giro }");
    expect(code).toContain("fill: serie, fx: grupo");
  });

  it("values carry the facet and apply even with a colour (always present)", () => {
    const code = flat("grouped-bar", grouped, { showValues: true, aggregate: "median" });
    expect(code).toContain('Plot.groupX({ y: "median", text: textoDeBarra }, { x: serie, y: valor, text: valor, fx: grupo, dy: -4, lineAnchor: "bottom" })');
  });
});

describe("stacked-bar", () => {
  const stacked = { xColumn: "estado", yColumn: "ventas", colorColumn: "region" };

  it("never thins the labels and keeps the legacy sort by default", () => {
    const code = flat("stacked-bar", stacked);
    expect(code).not.toContain("etiquetasQueCaben");
    expect(code).toContain('sort: { x: "y", reduce: "sum", reverse: true }');
    expect(code).toContain("const margenIzquierdo = margenParaCifraCompacta(mayorSuma(datos, categoria, valor));");
    expect(code).toContain('y: { type: varianzaAlta(sumas) ? "log" : undefined, label: valor, tickFormat: formatoDeNumeros(valor, sumas) }');
  });

  it("order replaces the legacy sort with the domain and passes the segment", () => {
    const code = flat("stacked-bar", stacked, { order: "desc" });
    expect(code).not.toContain("sort:");
    expect(code).toContain('const orden = ordenPorValor(datos, categoria, valor, "sum", "desc", segmento);');
    expect(code).toContain("x: { domain: orden,");
  });

  it("has no values setting", () => {
    expect(flat("stacked-bar", stacked, { showValues: true })).toBe(flat("stacked-bar", stacked));
  });
});
