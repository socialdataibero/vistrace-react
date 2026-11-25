import { describe, expect, it } from "vitest";
import { t } from "@/i18n";
import { CHART_CATALOG } from "@/lib/chartCatalog";
import type { ChartConfig, ColumnInfo } from "@/types/nodes";
import { DIRECT_CHART_IDS, type ChartSettings, type DirectChartId } from "../chartSettings";
import type { Expr } from "./ast";
import { FIELD_NAMES, REQUIRED_ROLES, ROLE_CONFIG_KEY } from "./fieldNames";
import { HELPER_NAMES } from "./helpers/catalog";
import { generateChartCode, generateChartProgram, type ChartCodeInput } from "./generate";

const col = (name: string, type: string): ColumnInfo => ({ name, type, nullable: true });

const COLUMNS = [
  col("estado", "VARCHAR"),
  col("ventas", "DOUBLE"),
  col("region", "VARCHAR"),
  col("fecha", "DATE"),
  col("marca", "TIMESTAMP"),
  col("anio", "INTEGER"),
  col("lat", "DOUBLE"),
  col("lon", "DOUBLE"),
];

/** A full set of fields for each of the 19 types, over COLUMNS. */
const FIELDS: Record<DirectChartId, Partial<ChartConfig>> = {
  "vertical-bar": { xColumn: "estado", yColumn: "ventas", colorColumn: "region" },
  "horizontal-bar": { xColumn: "ventas", yColumn: "estado", colorColumn: "region" },
  "grouped-bar": { yColumn: "ventas", colorColumn: "region", facetColumn: "estado" },
  "stacked-bar": { xColumn: "estado", yColumn: "ventas", colorColumn: "region" },
  histogram: { xColumn: "ventas" },
  "temporal-histogram": { xColumn: "fecha" },
  "line-chart": { xColumn: "fecha", yColumn: "ventas" },
  "multi-series-line": { xColumn: "fecha", yColumn: "ventas", colorColumn: "region" },
  "area-chart": { xColumn: "fecha", yColumn: "ventas", colorColumn: "region" },
  scatterplot: { xColumn: "anio", yColumn: "ventas", colorColumn: "region" },
  "bubble-chart": { xColumn: "anio", yColumn: "ventas", sizeColumn: "lat", colorColumn: "region" },
  "dot-comparison": { xColumn: "estado", yColumn: "ventas", colorColumn: "region" },
  beeswarm: { xColumn: "ventas", colorColumn: "region" },
  "box-plot": { xColumn: "estado", yColumn: "ventas" },
  "faceted-dodge": { xColumn: "ventas", facetColumn: "estado", colorColumn: "region" },
  "barcode-strip-plot": { xColumn: "ventas", yColumn: "estado", colorColumn: "region" },
  heatmap: { xColumn: "estado", yColumn: "region", colorColumn: "ventas" },
  "grid-cartogram": { xColumn: "anio", yColumn: "lat", colorColumn: "ventas", labelColumn: "estado" },
  "link-chart": { xColumn: "lat", yColumn: "lon", x2Column: "anio", y2Column: "ventas", colorColumn: "region", labelColumn: "estado" },
};

function input(chart: string, fields: Partial<ChartConfig>, columns: ColumnInfo[] = COLUMNS, settings: ChartSettings = {}): ChartCodeInput {
  const entry = CHART_CATALOG.find((candidate) => candidate.id === chart);
  return { config: { chartType: entry?.chartType ?? "bar", chartCatalogId: chart, ...fields }, columns, settings };
}

function codeOf(chart: string, fields: Partial<ChartConfig>, columns?: ColumnInfo[], settings?: ChartSettings): string {
  const result = generateChartCode(input(chart, fields, columns, settings));
  if (result.kind !== "code") throw new Error(`No code: ${result.kind}`);
  return result.code.split(`\n\n// ${t("charts.codegen.rules")}\n`)[0];
}

function walk(expr: Expr, visit: (expr: Expr, parent: Expr | null) => void, parent: Expr | null = null): void {
  visit(expr, parent);
  switch (expr.kind) {
    case "arr":
      expr.items.forEach((item) => walk(item, visit, expr));
      break;
    case "obj":
      expr.entries.forEach((entry) => walk("spread" in entry ? entry.spread : entry.value, visit, expr));
      break;
    case "call":
      expr.args.forEach((arg) => walk(arg, visit, expr));
      break;
    case "sub":
      walk(expr.left, visit, expr);
      walk(expr.right, visit, expr);
      break;
    case "cond":
      walk(expr.test, visit, expr);
      walk(expr.then, visit, expr);
      walk(expr.else, visit, expr);
      break;
    default:
  }
}

describe("generateChartProgram: result kinds", () => {
  it("not-ready when a required field is missing, checked first", () => {
    expect(generateChartProgram(input("vertical-bar", { xColumn: "estado" })).kind).toBe("not-ready");
    expect(generateChartProgram({ config: {}, columns: COLUMNS, settings: {} }).kind).toBe("not-ready");
  });

  it("not-convertible for charts that are not direct", () => {
    expect(generateChartProgram(input("treemap", { xColumn: "estado", yColumn: "ventas" })).kind).toBe("not-convertible");
    expect(generateChartProgram(input("waffle-chart", { xColumn: "estado", yColumn: "ventas" })).kind).toBe("not-convertible");
    expect(generateChartProgram({ config: { chartType: "grid", chartCatalogId: "unknown", xColumn: "a", yColumn: "b", colorColumn: "c" }, columns: [], settings: {} }).kind).toBe("not-convertible");
    expect(generateChartProgram({ config: { chartType: "stackedBar", chartCatalogId: "unknown", xColumn: "a", yColumn: "b", colorColumn: "c" }, columns: [], settings: {} }).kind).toBe("not-convertible");
  });

  it("empty when a legacy alias is ready but misses what the type draws", () => {
    // `dot` asks only for X in the legacy rules; dot-comparison needs Y as well.
    const result = generateChartProgram({ config: { chartType: "dot", chartCatalogId: "unknown", xColumn: "estado" }, columns: COLUMNS, settings: {} });
    expect(result.kind).toBe("empty");
  });

  it("the aliases of the legacy dispatch reach the 19 types", () => {
    const aliases: Array<[ChartConfig["chartType"], string]> = [["bar", "vertical-bar"], ["barY", "vertical-bar"], ["barX", "horizontal-bar"], ["line", "line-chart"], ["area", "area-chart"], ["scatter", "scatterplot"], ["box", "box-plot"]];
    for (const [chartType, chart] of aliases) {
      const result = generateChartProgram({ config: { chartType, chartCatalogId: "unknown", xColumn: "fecha", yColumn: "ventas" }, columns: COLUMNS, settings: {} });
      expect(result.kind === "program" && result.chart).toBe(chart);
    }
  });

  it("the required roles agree with the catalog", () => {
    for (const chart of DIRECT_CHART_IDS) {
      const entry = CHART_CATALOG.find((candidate) => candidate.id === chart);
      const requiredByCatalog = Object.entries(entry?.fields ?? {}).filter(([, need]) => need === "required").map(([field]) => field).sort();
      const keys = { x: "x", y: "y", x2: "x2", y2: "y2", color: "color", size: "size", label: "label", facet: "facet" };
      const mine = REQUIRED_ROLES[chart].map((role) => keys[role]).sort();
      // The generator may ask for more than the catalog (multi-series-line, barcode-strip-plot) but never less.
      for (const field of requiredByCatalog) expect(mine).toContain(field);
    }
  });
});

describe("generateChartProgram: every type", () => {
  it.each(DIRECT_CHART_IDS)("%s gives a program, valid code and valid names", (chart) => {
    const result = generateChartProgram(input(chart, FIELDS[chart]));
    expect(result.kind).toBe("program");
    if (result.kind !== "program") return;
    expect(result.chart).toBe(chart);
    const names = result.program.sections.flatMap((sec) => sec.statements.map((st) => st.name));
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) {
      expect(name).toMatch(/^[a-z][A-Za-z]*$/);
      expect((HELPER_NAMES as readonly string[]).includes(name)).toBe(false);
    }
    const code = generateChartCode(input(chart, FIELDS[chart]));
    expect(code.kind).toBe("code");
    if (code.kind === "code") {
      // The runtime wraps the body in an async function, so a top-level return is legal there.
      expect(() => new Function("Plot", "d3", "datos", "width", "height", `return (async function () {\n${code.code}\n}).call(this)`)).not.toThrow();
    }
  });

  it.each(DIRECT_CHART_IDS)("%s starts with the two header lines and the columns", (chart) => {
    const code = codeOf(chart, FIELDS[chart]);
    const lines = code.split("\n");
    expect(lines[0]).toMatch(/^\/\/ Gráfica «.+» hecha con Observable Plot\.$/);
    expect(lines[1]).toBe(`// ${t("charts.codeStep.starterLine2")}`);
    expect(lines[2]).toBe("");
    expect(lines[3]).toBe(`// ${t("charts.codegen.columns")}`);
  });

  it.each(DIRECT_CHART_IDS)("%s names the columns with the constants of the table", (chart) => {
    const code = codeOf(chart, FIELDS[chart]);
    const names = FIELD_NAMES[chart];
    for (const [role, constName] of Object.entries(names)) {
      const column = FIELDS[chart][ROLE_CONFIG_KEY[role as keyof typeof ROLE_CONFIG_KEY]];
      if (!column) continue;
      // The barcode reads its colour only at run time, and may not need every constant.
      if (chart === "barcode-strip-plot" && role === "color") continue;
      expect(code).toContain(`const ${constName} = ${JSON.stringify(column)};`);
    }
  });

  it.each(DIRECT_CHART_IDS)("%s never passes undefined as an option, except the stacked log type", (chart) => {
    const result = generateChartProgram(input(chart, FIELDS[chart]));
    if (result.kind !== "program") throw new Error("no program");
    const visit = (expr: Expr, parent: Expr | null) => {
      if (expr.kind === "lit" && expr.value === undefined) {
        expect(chart).toBe("stacked-bar");
        expect(parent?.kind).toBe("cond");
      }
    };
    result.program.sections.forEach((sec) => sec.statements.forEach((st) => walk(st.value, visit)));
    walk(result.program.plot, visit);
  });

  it.each(DIRECT_CHART_IDS)("%s puts the Plot.plot keys in the contract order", (chart) => {
    const result = generateChartProgram(input(chart, FIELDS[chart]));
    if (result.kind !== "program") throw new Error("no program");
    const plot = result.program.plot;
    if (plot.kind !== "call") throw new Error("not a call");
    const options = plot.args[0];
    if (options.kind !== "obj") throw new Error("not an object");
    const keys = options.entries.map((entry) => ("key" in entry ? entry.key : "..."));
    const order = ["width", "height", "marginLeft", "marginBottom", "marginTop", "marginRight", "grid", "style", "fx", "x", "y", "color", "marks"];
    const positions = keys.map((key) => order.indexOf(key));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(keys.slice(0, 2)).toEqual(["width", "height"]);
    expect(keys[keys.length - 1]).toBe("marks");
  });

  it("the text does not change between two generations of the same input", () => {
    for (const chart of DIRECT_CHART_IDS) {
      expect(codeOf(chart, FIELDS[chart])).toBe(codeOf(chart, FIELDS[chart]));
    }
  });

  it("unrelated config keys (title, caption, other fields) never change the text", () => {
    const base = codeOf("vertical-bar", { xColumn: "estado", yColumn: "ventas" });
    expect(codeOf("vertical-bar", { xColumn: "estado", yColumn: "ventas", title: "Hola", caption: "Pie", sizeColumn: "lat", facetColumn: "region" })).toBe(base);
  });
});

describe("generateChartProgram: header, size and scale columns", () => {
  it("uses the type's label in the header, and a custom header when given", () => {
    const def = generateChartProgram(input("vertical-bar", FIELDS["vertical-bar"]));
    if (def.kind !== "program") throw new Error("no program");
    expect(def.program.header).toEqual([t("charts.codegen.header", { type: "Columnas" }), t("charts.codeStep.starterLine2")]);
    const custom = generateChartProgram({ ...input("vertical-bar", FIELDS["vertical-bar"]), header: [t("charts.codeStep.starterLine1"), t("charts.codeStep.starterLine2")] });
    if (custom.kind !== "program") throw new Error("no program");
    expect(custom.program.header[0]).toBe(t("charts.codeStep.starterLine1"));
  });

  it("uses the label of the catalog for an alias with no entry", () => {
    const result = generateChartProgram({ config: { chartType: "bar", chartCatalogId: "unknown", xColumn: "estado", yColumn: "ventas" }, columns: COLUMNS, settings: {} });
    if (result.kind !== "program") throw new Error("no program");
    expect(result.program.header[0]).toBe(t("charts.codegen.header", { type: "Columnas" }));
  });

  it("declares the size with the minimums of «Crear gráfica»", () => {
    const code = codeOf("vertical-bar", FIELDS["vertical-bar"]);
    expect(code).toContain("const anchoGrafica = Math.max(340, width);");
    expect(code).toContain("const altoGrafica = Math.max(220, height);");
  });

  it("computes scaleColumns as ChartNode does", () => {
    const grouped = generateChartProgram(input("grouped-bar", FIELDS["grouped-bar"]));
    const faceted = generateChartProgram(input("faceted-dodge", FIELDS["faceted-dodge"]));
    const bubble = generateChartProgram(input("bubble-chart", FIELDS["bubble-chart"]));
    if (grouped.kind !== "program" || faceted.kind !== "program" || bubble.kind !== "program") throw new Error("no program");
    expect(grouped.scaleColumns).toEqual({ x: "region", y: "ventas", fx: "estado", color: "region", r: undefined });
    expect(faceted.scaleColumns).toEqual({ x: "ventas", y: "ventas", fx: "estado", color: "region", r: undefined });
    expect(bubble.scaleColumns).toMatchObject({ x: "anio", y: "ventas", color: "region", r: "lat" });
  });
});

describe("generateChartProgram: data preparation (contract 2.4)", () => {
  const line = { xColumn: "fecha", yColumn: "ventas" };

  it("a numeric temporal X needs nothing", () => {
    expect(codeOf("line-chart", { xColumn: "anio", yColumn: "ventas" })).not.toContain("filas");
  });

  it("a DATE or TIMESTAMP temporal X is parsed too: the catalog keeps text of another shape as it arrived", () => {
    expect(codeOf("line-chart", line)).toContain("const filas = conFechas(datos, tiempo);");
    expect(codeOf("line-chart", line, [col("fecha", "TIMESTAMP"), col("ventas", "DOUBLE")])).toContain("const filas = conFechas(datos, tiempo);");
  });

  it("a text or unknown temporal X is parsed, and every later read uses filas", () => {
    for (const columns of [[col("fecha", "VARCHAR"), col("ventas", "DOUBLE")], [col("ventas", "DOUBLE")]]) {
      const code = codeOf("line-chart", line, columns);
      expect(code).toContain(`// ${t("charts.codegen.datesParse")}`);
      expect(code).toContain("const filas = conFechas(datos, tiempo);");
      expect(code).toContain("const tiempos = columna(filas, tiempo);");
      expect(code.split("const filas = conFechas(datos, tiempo);")[1].includes("datos")).toBe(false);
      expect(code).toContain("ticks: etiquetasQueCaben(tiempos, anchoDelEje, 0)");
      expect(code).toContain("const anchoDelEje = anchoGrafica - margenIzquierdo;");
    }
  });

  it("a DATE column used as a category becomes text", () => {
    const code = codeOf("vertical-bar", { xColumn: "fecha", yColumn: "ventas" });
    expect(code).toContain(`// ${t("charts.codegen.datesAsText")}`);
    expect(code).toContain("const filas = fechasComoTexto(datos, [categoria]);");
    expect(code).not.toContain("conFechas");
  });

  it("every used DATE column except the temporal X becomes text", () => {
    const code = codeOf("line-chart", { xColumn: "fecha", yColumn: "ventas", colorColumn: "marca" });
    expect(code).toContain("const filas = conFechas(\n  fechasComoTexto(datos, [color]),\n  tiempo\n);");
    // The same column as X and as colour is read as dates, as today; only the legend decision reads the raw text.
    const same = codeOf("line-chart", { xColumn: "fecha", yColumn: "ventas", colorColumn: "fecha" });
    expect(same).toContain("const filas = conFechas(datos, tiempo);");
    expect(same).toContain("const colores = columna(fechasComoTexto(datos, [color]), color);");
    expect(same).toContain("legend: mostrarLeyenda(colores)");
    // Y that is the X column: its margin and labels read the raw text too.
    const both = codeOf("line-chart", { xColumn: "fecha", yColumn: "fecha" });
    expect(both).toMatch(/margenParaCifras\(valores\)/);
  });

  it("needing both composes them", () => {
    const code = codeOf("line-chart", { xColumn: "marca", yColumn: "ventas", colorColumn: "fecha" }, [col("marca", "VARCHAR"), col("ventas", "DOUBLE"), col("fecha", "DATE")]);
    expect(code).toContain("const filas = conFechas(\n  fechasComoTexto(datos, [color]),\n  tiempo\n);");
    expect(code).toContain(`// ${t("charts.codegen.datesAsText")}\n// ${t("charts.codegen.datesParse")}`);
  });

  it("a column missing from the columns counts as unknown: never text, parsed as X", () => {
    const code = codeOf("vertical-bar", { xColumn: "fecha", yColumn: "ventas" }, [col("ventas", "DOUBLE")]);
    expect(code).not.toContain("filas");
    const scatter = codeOf("scatterplot", { xColumn: "fecha", yColumn: "ventas" }, [col("ventas", "DOUBLE")]);
    expect(scatter).toContain("conFechas(datos, ejeX)");
  });

  it("the types that are not temporal never parse dates", () => {
    expect(codeOf("vertical-bar", { xColumn: "estado", yColumn: "ventas" }, [col("estado", "VARCHAR"), col("ventas", "DOUBLE")])).not.toContain("conFechas");
    expect(codeOf("histogram", { xColumn: "estado" }, [col("estado", "VARCHAR")])).not.toContain("conFechas");
  });
});

describe("generateChartProgram: settings", () => {
  it("passes the resolved settings to the emitters", () => {
    const code = codeOf("vertical-bar", { xColumn: "estado", yColumn: "ventas" }, COLUMNS, { xLabels: "vertical", grid: "off", aggregate: "mean" });
    expect(code).toContain("const giro = -90;");
    expect(code).toContain("grid: false,");
    expect(code).toContain('groupX({ y: "mean" }');
  });

  it("ignores the settings that do not apply to the type", () => {
    const base = codeOf("line-chart", FIELDS["line-chart"]);
    expect(codeOf("line-chart", FIELDS["line-chart"], COLUMNS, { xLabels: "vertical", order: "desc", aggregate: "min", showValues: true })).toBe(base);
  });
});
